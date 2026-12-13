import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test, vi } from 'vitest';
import {
  endMockLogin,
  startMockLogin,
} from '../../../../../mocks/login-session.js';
import { server } from '../../../../../mocks/server.js';
import { MarkdownContent } from '../../shared/ui/markdown/MarkdownContent.jsx';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';
test('главная показывает последние новости и общую навигацию', async () => {
  renderWithProviders(<App />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'ЗАРЯ: Марш Революции' }),
  ).toBeInTheDocument();
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('маршрут новостей выбирает страницу списка', async () => {
  renderWithProviders(<App />, '/news');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Новости' }),
  ).toBeInTheDocument();
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.getAllByRole('article')).toHaveLength(12);
});

test('неизвестный маршрут показывает страницу 404', () => {
  renderWithProviders(<App />, '/unknown');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Страница не найдена' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('маршрут входа предлагает перейти в Keycloak', async () => {
  renderWithProviders(<App />, '/login');

  expect(
    screen.getByRole('heading', { level: 1, name: 'Вход' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Вход' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    await screen.findByRole('button', { name: 'Войти через Keycloak' }),
  ).toBeInTheDocument();
});

test('обычный режим после возврата на вход открывает профиль и завершает сессию через API', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const logoutRequest = vi.fn();
  server.use(
    http.get('http://localhost:3000/api/auth/csrf', () =>
      HttpResponse.json({ token: 'test-csrf-token' }),
    ),
    http.post('http://localhost:3000/api/auth/logout', ({ request }) => {
      logoutRequest(request.headers.get('X-CSRF-Token'));
      endMockLogin();
      return new HttpResponse(null, { status: 204 });
    }),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/login');
    expect(
      await screen.findByText('zarya@example.test', { exact: true }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'href',
      '/profile',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Отладочный вид' }));
    expect(screen.getByText('Ответ /api/auth/session')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    expect(
      await screen.findByRole('button', { name: 'Войти через Keycloak' }),
    ).toBeEnabled();
    expect(logoutRequest).toHaveBeenCalledWith('test-csrf-token');
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

test('тестовый вход открывает профиль с ответами API и сохраняется до выхода', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    const app = (
      <App mockAuth={{ startLogin: startMockLogin, logout: endMockLogin }} />
    );
    const firstVisit = renderWithProviders(app, '/login');
    const login = screen.getByRole('button', { name: 'Тестовый вход' });
    await waitFor(() => expect(login).toBeEnabled());
    fireEvent.click(login);
    expect(
      await screen.findByRole('heading', { name: 'Профиль', level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByText('zarya@example.test', { exact: true }),
    ).toBeVisible();
    expect(screen.queryByText('Ответ /api/me')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отладочный вид' }));
    const profile = screen.getByRole('region', { name: 'Данные аккаунта' });
    expect(
      await within(profile).findByText('zarya@example.test', { exact: true }),
    ).toBeVisible();
    expect(within(profile).getByText('Ответ /api/me')).toBeVisible();
    const session = screen.getByRole('region', { name: 'Сессия и права' });
    expect(within(session).getByText('active', { exact: true })).toBeVisible();
    expect(within(session).getByText('Ответ /api/auth/session')).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: 'Пользовательский вид' }),
    );
    expect(
      screen.queryByRole('region', { name: 'Сессия и права' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Новости' }));
    expect(
      await screen.findByRole('heading', { name: 'Новости', level: 1 }),
    ).toBeVisible();
    const profileLink = screen.getByRole('link', { name: 'Профиль' });
    expect(profileLink).toHaveAttribute('href', '/profile');
    expect(profileLink).not.toHaveAttribute('aria-current');
    firstVisit.unmount();

    const secondVisit = renderWithProviders(app, '/news');
    fireEvent.click(await screen.findByRole('link', { name: 'Профиль' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти' }));
    expect(
      await screen.findByRole('button', { name: 'Тестовый вход' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Вход' })).toHaveAttribute(
      'href',
      '/login',
    );
    secondVisit.unmount();

    renderWithProviders(app, '/profile');
    expect(
      await screen.findByRole('button', { name: 'Тестовый вход' }),
    ).toBeVisible();
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

test('отказ в доступе к профилю перепроверяет сессию и возвращает на вход', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  server.use(
    http.get('http://localhost:3000/api/me', () => {
      endMockLogin();
      return new HttpResponse(null, { status: 401 });
    }),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/profile');
    expect(
      await screen.findByRole('heading', { name: 'Вход', level: 1 }),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Профиль' }),
    ).not.toBeInTheDocument();
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

test('некорректный ответ API профиля отображается как ошибка', async () => {
  server.use(
    http.get('http://localhost:3000/api/me', () => HttpResponse.json(null)),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/profile');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось получить профиль.',
    );
    expect(
      screen.getByRole('button', { name: 'Повторить запрос' }),
    ).toBeEnabled();
  } finally {
    endMockLogin();
  }
});

test('по истечении сессии шапка переключается на вход без смены страницы', async () => {
  const expiresAt = new Date(Date.now() + 1200).toISOString();
  window.sessionStorage.setItem('zarya-mock-login-session', expiresAt);

  try {
    renderWithProviders(<App />, '/news');
    expect(await screen.findByRole('link', { name: 'Профиль' })).toBeVisible();
    expect(
      await screen.findByRole('link', { name: 'Вход' }, { timeout: 2500 }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Новости', level: 1 }),
    ).toBeVisible();
  } finally {
    endMockLogin();
  }
});

test('при смене раздела ссылки шапки сохраняются в DOM, а меню закрывается', () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/login');
    const homeLink = screen.getByRole('link', { name: 'Главная' });
    const loginLink = screen.getByRole('link', { name: 'Вход' });
    const menuToggle = screen.getByText('Меню', { selector: 'button' });

    fireEvent.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('link', { name: 'На главную' }));

    expect(screen.getByRole('link', { name: 'Главная' })).toBe(homeLink);
    expect(homeLink).toHaveAttribute('aria-current', 'page');
    expect(loginLink).not.toHaveAttribute('aria-current');
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  } finally {
    scrollTo.mockRestore();
  }
});

test('карточка новости открывает статью с Markdown', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/news');
    fireEvent.click(await screen.findByRole('link', { name: 'Новая ЗАРЯ' }));
    await screen.findByRole('heading', {
      level: 1,
      name: 'Новая ЗАРЯ',
    });
    expect(await screen.findByText(/^Да, не все смогли/)).toBeVisible();
    expect(screen.getAllByText(/^Летний перерыв позади/)).toHaveLength(1);
    expect(screen.getByText('Что интересно именно вам?')).toBeVisible();
    const related = await screen.findByRole('region', {
      name: 'Другие новости',
    });
    expect(
      within(related)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/news/telegram-73', '/news/telegram-72', '/news/telegram-70']);
    expect(screen.getByRole('link', { name: 'Новости' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  } finally {
    scrollTo.mockRestore();
  }
});

test('единая галерея открывается на выбранном фото и листается в порядке статьи', async () => {
  renderWithProviders(<App />, '/news/telegram-43');

  const photo = await screen.findByRole('button', {
    name: /^Открыть фото: На карточке/,
  });
  const cover = screen.getByRole('button', {
    name: /^Открыть обложку: Фейерверк/,
  });
  expect(
    screen.getAllByRole('button', { name: /^Открыть фото:/ }),
  ).toHaveLength(7);
  const dialog = screen.getByRole('dialog', { hidden: true });
  // JSDOM does not implement native dialog controls.
  Object.assign(dialog, {
    showModal: () => dialog.setAttribute('open', ''),
    close: () => {
      dialog.removeAttribute('open');
      fireEvent(dialog, new Event('close'));
    },
  });
  const viewer = within(dialog);

  /** @param {number} position @param {number} id @param {string} caption @param {number} [total] */
  function expectFrame(position, id, caption, total = 8) {
    expect(viewer.getByRole('status')).toHaveTextContent(
      `${position} / ${total}`,
    );
    expect(viewer.getByRole('img')).toHaveAttribute(
      'src',
      `http://localhost:3000/api/images/news-photo-${id}`,
    );
    expect(viewer.getByText(caption)).toBeVisible();
  }

  expect(screen.getByText('Год ЗАРИ в цифрах и эмоциях')).toBeVisible();
  expect(screen.getByText('Активность в канале за 2025 год')).toBeVisible();
  fireEvent.click(photo);
  expectFrame(2, 20, 'Активность в канале за 2025 год');
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');
  const previous = viewer.getByRole('button', { name: 'Предыдущий кадр' });
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(previous);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');
  fireEvent.click(viewer.getByRole('button', { name: 'Следующий кадр' }));
  expectFrame(2, 20, 'Активность в канале за 2025 год');
  fireEvent.click(dialog);
  expect(dialog).not.toHaveAttribute('open');
  expect(photo).toHaveFocus();

  const greeting = screen.getByRole('button', {
    name: /^Открыть фото: Логотип/,
  });
  expect(greeting.closest('figure')?.querySelector('figcaption')).toBeNull();
  fireEvent.click(greeting);
  expect(viewer.getByRole('status')).toHaveTextContent('8 / 8');
  expect(
    viewer.getByRole('button', { name: 'Следующий кадр' }),
  ).toHaveAttribute('aria-disabled', 'true');
  expect(dialog.querySelector('figcaption')).toBeNull();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(greeting).toHaveFocus();
  fireEvent.click(cover);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');

  fireEvent.error(viewer.getByRole('img'));
  expect(viewer.getByText('Не удалось загрузить фото')).toBeVisible();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(cover);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');

  fireEvent.error(within(cover).getByRole('img'));
  expect(
    await viewer.findByText('Активность в канале за 2025 год'),
  ).toBeVisible();
  expectFrame(1, 20, 'Активность в канале за 2025 год', 7);
  const selectedPhoto = viewer.getByRole('img');

  fireEvent.error(within(greeting).getByRole('img'));
  expect(await viewer.findByText('/ 6')).toBeVisible();
  expect(viewer.getByRole('img')).toBe(selectedPhoto);
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(photo).toHaveFocus();
});

test('перерисовка Markdown сохраняет кнопку просмотра фотографии', async () => {
  const image = '![Описание](/api/images/news-photo-20)';
  const { rerender } = render(
    <MarkdownContent articlePhotos>{image}</MarkdownContent>,
  );
  const photo = await screen.findByRole('button', {
    name: 'Открыть фото: Описание',
  });

  rerender(
    <MarkdownContent articlePhotos>
      {image + '\n\nНовый абзац'}
    </MarkdownContent>,
  );

  expect(screen.getByRole('button', { name: 'Открыть фото: Описание' })).toBe(
    photo,
  );
  expect(screen.getByText('Новый абзац')).toBeVisible();
});

test('типографика новости оформляет прозу и сохраняет код и адреса', async () => {
  const markdown = [
    '## "**Новая** ЗАРЯ"',
    '',
    'Сюжет- это стратегия из-за выбора героев. Главы 1–3 и диапазон 10 - 12.',
    '',
    '> Цитата -- это [ссылка](https://example.com/a-b?q=%22abc%22).',
    '',
    'Пример: `"слово" - слово`.',
    '',
    '~~~text',
    '"слово" - слово',
    '~~~',
    '',
    '![Кадр](/api/images/news-photo-20 "Сцена - пример")',
  ].join('\n');
  const { container } = renderWithProviders(
    <MarkdownContent articlePhotos>{markdown}</MarkdownContent>,
  );

  const heading = await screen.findByRole('heading', { name: '«Новая ЗАРЯ»' });
  expect(heading.querySelector('strong')).toHaveTextContent('Новая');
  expect(
    screen.getByText(
      'Сюжет — это стратегия из-за выбора героев. Главы 1–3 и диапазон 10 - 12.',
    ),
  ).toBeVisible();
  expect(container.querySelector('blockquote')?.textContent).toContain(
    'Цитата\u00a0— это ссылка.',
  );
  expect(screen.getByRole('link', { name: 'ссылка' })).toHaveAttribute(
    'href',
    'https://example.com/a-b?q=%22abc%22',
  );
  expect(container.querySelector('p > code')?.textContent).toBe(
    '"слово" - слово',
  );
  expect(container.querySelector('pre > code')?.textContent).toBe(
    '"слово" - слово\n',
  );
  expect(container.querySelector('figcaption')?.textContent).toBe(
    'Сцена\u00a0— пример',
  );
});

test('новость сохраняет начальный отступ блока кода в Markdown', async () => {
  server.use(
    http.get('http://localhost:3000/api/news/markdown', () =>
      HttpResponse.json({
        id: 'markdown',
        title: 'Проверка Markdown',
        summary: 'Анонс публикации.',
        publishedAt: '2025-12-30T10:25:06Z',
        coverUrl: null,
        bodyMarkdown: '    SELECT 1;\n\nТекст статьи.',
      }),
    ),
  );
  renderWithProviders(<App />, '/news/markdown');

  expect((await screen.findByText('SELECT 1;')).closest('pre')).toBeVisible();
  expect(screen.getByText('Текст статьи.')).toBeVisible();
});

test('ссылка из статьи восстанавливает прокрутку и страницы ленты', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('scrollY', 1600);

  try {
    renderWithProviders(<App />, '/news');
    await screen.findByText('Новая ЗАРЯ');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Мир игры' }));
    await screen.findByRole('heading', { level: 1, name: 'Мир игры' });

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Все новости',
    });
    expect(backLink).toHaveAttribute('href', '/news');
    fireEvent.click(backLink);

    expect(screen.getAllByRole('article')).toHaveLength(24);
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 1600,
      behavior: 'instant',
    });
  } finally {
    vi.unstubAllGlobals();
    scrollTo.mockRestore();
  }
});

test('ссылка из открытой напрямую статьи ведёт в ленту', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/news/telegram-74');
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Новая ЗАРЯ',
    });
    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Все новости',
    });
    expect(heading.nextElementSibling).toBe(backLink.parentElement);
    expect(backLink.parentElement?.querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-07-20T14:59:54.000Z',
    );
    fireEvent.click(backLink);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Новости' }),
    ).toBeVisible();
    await screen.findByText('Новая ЗАРЯ');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  } finally {
    scrollTo.mockRestore();
  }
});

test('лента обновлений открывает публикацию с секциями в порядке контракта', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/updates');
    const firstUpdate = await screen.findByRole('link', {
      name: 'Глобальная карта',
    });
    expect(firstUpdate).toHaveAttribute('href', '/updates/mock-update-1');
    const scale = screen.getByRole('navigation', { name: 'Шкала версий' });
    await within(scale).findByRole('button', {
      name: 'Ветка 0.0: перейти к 0.0.0',
    });
    const labels = within(scale)
      .getAllByRole('button')
      .map((mark) => mark.getAttribute('aria-label'));
    expect(labels).toHaveLength(36);
    const firstOriginal = labels.indexOf('Перейти к версии 0.4.2');
    expect(labels.slice(firstOriginal, firstOriginal + 3)).toEqual([
      'Перейти к версии 0.4.2',
      'Перейти к версии 0.4.1',
      'Ветка 0.4: перейти к 0.4.0',
    ]);
    expect(labels.slice(firstOriginal + 7, firstOriginal + 9)).toEqual([
      'Перейти к версии 0.2.2',
      'Ветка 0.2: перейти к 0.2.1',
    ]);
    expect(within(firstUpdate).queryByAltText('')).not.toBeInTheDocument();
    expect(within(firstUpdate).getByText('0.4.2')).toBeVisible();
    expect(firstUpdate).toHaveAccessibleDescription('Версия 0.4.2');
    fireEvent.click(firstUpdate);
    await screen.findByRole('heading', {
      level: 1,
      name: 'Глобальная карта',
    });
    expect(screen.getByText('Версия 0.4.2')).toBeVisible();
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map(({ textContent }) => textContent),
    ).toEqual(['Нововведения', 'Изменения', 'Исправления']);
  } finally {
    scrollTo.mockRestore();
  }
});

test('подробная карточка сохраняет сводку при ошибке и повторяет загрузку', async () => {
  let attempts = 0;
  server.use(
    http.get(
      'http://localhost:3000/api/updates/mock-update-archive-1.0.0',
      () => {
        attempts += 1;
        if (attempts === 1) {
          return new HttpResponse(null, { status: 503 });
        }
        return undefined;
      },
    ),
  );
  try {
    renderWithProviders(<App />, '/updates');
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: '1.0.0' },
    });
    await screen.findByText('1.0.0', {
      selector: '.update-card__version-value',
    });
    expect(attempts).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Подробно' }));
    const card = within(await screen.findByRole('article'));
    await card.findByRole('alert');
    expect(card.getByText(/^Объединили подготовку/)).toBeVisible();
    fireEvent.click(await card.findByRole('button', { name: 'Повторить' }));
    expect(card.getByRole('link')).toHaveAttribute(
      'href',
      '/updates/mock-update-archive-1.0.0',
    );
    expect(
      await card.findByText('Перед выходом доступна сводка снаряжения.'),
    ).toBeVisible();
    expect(attempts).toBe(2);
  } finally {
    localStorage.removeItem('zarya.updates.view');
  }
});

test('поиск различает ветку, точную версию и упоминание номера в тексте', async () => {
  const items = ['1.0.0', 'v1.0.1', '1.0.10', '0.1.0', '11.0.0', '1.01.0'].map(
    (version, index) => ({
      id: 'release-' + index,
      title: 'Выпуск ' + index,
      version,
      summary: index === 1 ? 'Кампания' : 'Сравнение с 1.0',
      coverUrl: null,
      publishedAt: '2026-11-03T12:00:00Z',
    }),
  );
  server.use(
    http.get('http://localhost:3000/api/updates', ({ request }) => {
      const pageSize = Number(
        new URL(request.url).searchParams.get('pageSize'),
      );
      return HttpResponse.json({ items, page: 1, pageSize, nextPage: null });
    }),
  );
  renderWithProviders(<App />, '/updates');
  await screen.findByRole('link', { name: 'Выпуск 5' });
  const search = screen.getByRole('searchbox', { name: 'Поиск обновлений' });
  fireEvent.change(search, { target: { value: '1.0' } });
  expect(
    screen
      .getAllByRole('link', { name: /^Выпуск/ })
      .map((link) => link.getAttribute('aria-label')),
  ).toEqual(['Выпуск 0', 'Выпуск 1', 'Выпуск 2']);
  for (const value of ['1.0.1', 'V1.0 кампания']) {
    fireEvent.change(search, { target: { value } });
    expect(screen.getByRole('link', { name: /^Выпуск/ })).toHaveAccessibleName(
      'Выпуск 1',
    );
  }
});

test('поиск обновлений охватывает архив, а темы берутся из секций публикаций', async () => {
  renderWithProviders(<App />, '/updates');
  const search = screen.getByRole('searchbox', { name: 'Поиск обновлений' });
  fireEvent.change(search, { target: { value: '0.0.2' } });

  const release = await screen.findByRole('link', {
    name: 'Сброс выбора клетки',
  });
  expect(release).toHaveAttribute('href', '/updates/mock-update-13');

  const topic = screen.getByRole('combobox', { name: 'Тема' });
  fireEvent.click(topic);
  const selectedTopic = screen.getByRole('option', { name: 'Все темы' });
  fireEvent.keyDown(topic, { key: 'End' });
  expect(topic).toHaveAttribute(
    'aria-activedescendant',
    screen.getByRole('option', { name: 'Баланс' }).id,
  );
  expect(selectedTopic).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(topic, { key: 'Escape' });
  expect(topic).toHaveTextContent('Все темы');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  fireEvent.click(topic);
  fireEvent.click(screen.getByRole('option', { name: 'Исправления' }));
  expect(topic).toHaveTextContent('Исправления');
  expect(
    await screen.findByRole('link', { name: 'Сброс выбора клетки' }),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Релизы' }));
  expect(
    await screen.findByText('По этим условиям ничего не найдено.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Сброс выбора клетки' }),
  ).not.toBeInTheDocument();
});

test.each([
  ['/news', 'Все новости'],
  ['/updates', 'Все обновления'],
])(
  'детальная страница %s сохраняет ссылку возврата при 404',
  async (path, name) => {
    renderWithProviders(<App />, `${path}/unknown`);
    expect(
      await screen.findByRole('heading', { name: 'Публикация не найдена' }),
    ).toBeVisible();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name }),
    ).toHaveAttribute('href', path);
  },
);

test('лента обновлений автоматически загружает nextPage и пропускает повторы', async () => {
  const first = {
    id: 'release-1',
    title: 'Первый релиз',
    version: '1.0',
    summary: 'Сводка релиза.',
    coverUrl: null,
    publishedAt: '2026-11-03T12:00:00Z',
  };
  server.use(
    http.get('http://localhost:3000/api/updates', ({ request }) => {
      const { searchParams } = new URL(request.url);
      const page = Number(searchParams.get('page'));
      const pageSize = Number(searchParams.get('pageSize'));
      if (page === 1) {
        return HttpResponse.json({
          items: [first],
          page,
          pageSize,
          nextPage: 2,
        });
      }
      const second = { ...first, id: 'release-2', title: 'Второй релиз' };
      return HttpResponse.json({
        items: [first, second],
        page,
        pageSize,
        nextPage: null,
      });
    }),
  );
  renderWithProviders(<App />, '/updates');
  const firstUpdate = await screen.findByRole('link', { name: 'Первый релиз' });
  expect(within(firstUpdate).getByText('1.0')).toBeVisible();
  await screen.findByRole('link', { name: 'Второй релиз' });
  expect(screen.getAllByRole('link', { name: 'Первый релиз' })).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: 'Показать ещё' }),
  ).not.toBeInTheDocument();
});

test('старый адрес PressKit открывает материалы с файлами', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/presskit');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Материалы' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Логотип «ЗАРЯ» (PNG)' }),
    ).toHaveAttribute('download');
    expect(
      screen.getByRole('link', { name: 'Арт с флагом (PNG)' }),
    ).toHaveAttribute('download');
  } finally {
    scrollTo.mockRestore();
  }
});

test('опубликованный PressKit добавляет архив и контакты', async () => {
  server.use(
    http.get('http://localhost:3000/api/presskit', () =>
      HttpResponse.json({
        content: {
          longDescription: 'Тестовое опубликованное описание.',
          pressEmail: 'press@example.test',
          socialUrls: ['https://social.example.test/zarya'],
        },
        media: [],
        zipUrl: 'https://cdn.example.test/presskit.zip',
      }),
    ),
  );
  renderWithProviders(<App />, '/materials');
  expect(
    await screen.findByText('Тестовое опубликованное описание.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Скачать ZIP' })).toHaveAttribute(
    'href',
    'https://cdn.example.test/presskit.zip',
  );
  expect(
    screen.getByRole('link', { name: 'press@example.test' }),
  ).toHaveAttribute('href', 'mailto:press@example.test');
});

test('при возврате в новости сохраняет ранее загруженные страницы', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/news');
    await screen.findByText('О ходе разработки');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByText('Мир игры');

    fireEvent.click(screen.getByRole('link', { name: 'Главная' }));
    await screen.findByText('Развязка годовой разработки');
    expect(screen.getAllByRole('article')).toHaveLength(3);

    fireEvent.click(screen.getByRole('link', { name: 'Новости' }));
    expect(screen.getByRole('link', { name: 'Новости' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getAllByRole('article')).toHaveLength(24);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  } finally {
    scrollTo.mockRestore();
  }
});
