// Модуль Discussion.test.jsx — автоматические проверки.
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../../mocks/server.js';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import {
  startMockLogin,
  endMockLogin,
} from '../../../../../mocks/login-session.js';
import { Discussion } from './ui/Discussion.jsx';

afterEach(endMockLogin);

// Название: гость видит реакции и приглашение войти.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: гость видит реакции и приглашение войти.
test('гость видит реакции и приглашение войти', async () => {
  renderWithProviders(
    <Discussion
      collection="news"
      id="telegram-73"
      enabled
    />,
  );
  expect(await screen.findByText('Войдите')).toHaveAttribute('href', '/login');
  expect(
    await screen.findByRole('button', { name: 'Нравится 94' }),
  ).toBeDisabled();
  expect(
    await screen.findByText('А запись выступления осталась?'),
  ).toBeVisible();
  expect(screen.getByText('Не нравится')).toBeVisible();
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { expanded: true }));
  expect(screen.queryByText('А запись выступления осталась?')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});

// Название: выбор, замена и снятие реакции.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: выбор, замена и снятие реакции.
test('выбор, замена и снятие реакции', async () => {
  startMockLogin();
  renderWithProviders(
    <Discussion
      collection="news"
      id="telegram-74"
      enabled
    />,
  );
  await screen.findByRole('textbox');
  const first = await screen.findByRole('button', { name: 'Нравится 128' });
  await waitFor(() => expect(first).toBeEnabled());
  fireEvent.click(first);
  await screen.findByRole('button', { name: 'Нравится 129', pressed: true });
  const second = screen.getByRole('button', { name: 'Не нравится 6' });
  await waitFor(() => expect(second).toBeEnabled());
  fireEvent.click(second);
  await screen.findByRole('button', { name: 'Не нравится 7', pressed: true });
  expect(first).toHaveAttribute('aria-pressed', 'false');
  expect(first).toHaveTextContent('128');
  await waitFor(() => expect(second).toBeEnabled());
  fireEvent.click(second);
  await screen.findByRole('button', { name: 'Не нравится 6', pressed: false });
});

test.each(
  /** @type {const} */ ([
    ['news', 'telegram-73'],
    ['updates', 'mock-update-3'],
  ]),
)(
  '%s: автор меняет текст, отвечает и удаляет корень с сохранением ответа',
  async (collection, id) => {
    startMockLogin();
    renderWithProviders(
      <Discussion
        collection={collection}
        id={id}
        enabled
      />,
    );
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: 'Первый текст' } });
    fireEvent.click(screen.getByText('Отправить'));
    fireEvent.click(await screen.findByText('Изменить'));
    fireEvent.change(screen.getByDisplayValue('Первый текст'), {
      target: { value: 'Исправленный текст' },
    });
    fireEvent.click(screen.getByText('Сохранить'));
    await screen.findByText('Исправленный текст');
    const own = screen.getByRole('group', {
      name: 'Комментарий: Тестовый пользователь',
    });
    fireEvent.click(await within(own).findByText('Ответить'));
    fireEvent.change(screen.getByLabelText(/Ответ для/), {
      target: { value: 'Ответ в ветке' },
    });
    fireEvent.click(screen.getAllByText('Отправить')[1]);
    await screen.findByText('Ответ в ветке');
    fireEvent.click((await screen.findAllByText('Удалить'))[0]);
    fireEvent.click(screen.getByText('Да, удалить'));
    await screen.findByText('Комментарий недоступен');
    expect(screen.getByText('Ответ в ветке')).toBeInTheDocument();
  },
);

// Название: нет блока обсуждения, если сервер не поддерживает оба ресурса.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: нет блока обсуждения, если сервер не поддерживает оба ресурса.
test('нет блока обсуждения, если сервер не поддерживает оба ресурса', async () => {
  const base = 'http://localhost:3000/api/news/telegram-74/';
  const missing = () => new HttpResponse(null, { status: 404 });
  server.use(
    http.get(base + 'reactions', missing),
    http.get(base + 'comments', missing),
  );
  renderWithProviders(
    <Discussion
      collection="news"
      id="telegram-74"
      enabled
    />,
  );
  await waitFor(() =>
    expect(screen.queryByLabelText('Обсуждение новости')).toBeNull(),
  );
});

const updateUrl = 'http://localhost:3000/api/updates/mock-update-1/comments';

// Название: у выпуска нет запросов реакций, при закрытой форме ответы по-прежнему видны.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: у выпуска нет запросов реакций, при закрытой форме ответы по-прежнему видны.
test('у выпуска нет запросов реакций, при закрытой форме ответы по-прежнему видны', async () => {
  startMockLogin();
  const requests = /** @type {string[]} */ ([]);
  /** @param {{request:Request}} event */
  function record({ request }) {
    requests.push(request.url);
  }
  server.events.on('request:start', record);
  try {
    renderWithProviders(
      <Discussion
        collection="updates"
        id="mock-update-1"
        enabled={false}
      />,
    );
    await screen.findByText(/В списке операций,/);
    expect(screen.getByText('Комментарии отключены.')).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByLabelText('Реакции')).toBeNull();
    expect(requests.filter((url) => url.includes('/reaction'))).toEqual([]);
  } finally {
    server.events.removeListener('request:start', record);
  }
});

// Название: после скрытия корня сервером текст и имя скрыты, ответ остаётся.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: после скрытия корня сервером текст и имя скрыты, ответ остаётся.
test('после скрытия корня сервером текст и имя скрыты, ответ остаётся', async () => {
  server.use(
    http.get(updateUrl, () =>
      HttpResponse.json({
        items: [
          {
            id: 'update-mock-update-1-comment-0',
            materialType: 'update',
            materialId: 'mock-update-1',
            rootId: null,
            replyToCommentId: null,
            author: {
              id: null,
              displayName: 'Скрытый автор',
              avatarUrl: null,
              deleted: false,
            },
            text: null,
            createdAt: '2026-07-19T13:00:00Z',
            editedAt: null,
            isPlaceholder: true,
            repliesCount: 1,
          },
        ],
        page: 1,
        pageSize: 10,
        nextPage: null,
      }),
    ),
  );
  renderWithProviders(
    <Discussion
      collection="updates"
      id="mock-update-1"
      enabled
    />,
  );
  await screen.findByText('Комментарий недоступен');
  expect(await screen.findByText(/В списке операций,/)).toBeVisible();
  expect(screen.queryByText(/Скрытый автор/)).toBeNull();
});

test.each([
  ['Нарушение правил обсуждения.', 'Нарушение правил обсуждения.'],
  ['', 'Для этого действия нет разрешения.'],
])(
  'при запрете отправки сохраняется ввод, причина «%s»',
  async (message, expected) => {
    startMockLogin();
    server.use(
      http.post(updateUrl, () =>
        HttpResponse.json({ code: 'COMMENT_BANNED', message }, { status: 403 }),
      ),
    );
    renderWithProviders(
      <Discussion
        collection="updates"
        id="mock-update-1"
        enabled
      />,
    );
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: 'Мой комментарий' } });
    fireEvent.click(screen.getByText('Отправить'));
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(field).toHaveValue('Мой комментарий');
    expect(await screen.findByText(/В списке операций,/)).toBeVisible();
  },
);

// Название: новость и выпуск с одинаковым ID загружают независимые ветки, сбой можно повторить.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: новость и выпуск с одинаковым ID загружают независимые ветки, сбой можно повторить.
test('новость и выпуск с одинаковым ID загружают независимые ветки, сбой можно повторить', async () => {
  const url = 'http://localhost:3000/api/updates/telegram-73/comments';
  server.use(http.get(url, () => new HttpResponse(null, { status: 503 })));
  renderWithProviders(
    <>
      <Discussion
        collection="news"
        id="telegram-73"
        enabled
      />
      <Discussion
        collection="updates"
        id="telegram-73"
        enabled
      />
    </>,
  );
  const update = within(screen.getByLabelText('Обсуждение обновления'));
  await screen.findByText('А запись выступления осталась?');
  server.use(
    http.get(url, () =>
      HttpResponse.json({ items: [], page: 1, pageSize: 10, nextPage: null }),
    ),
  );
  fireEvent.click(await update.findByText('Повторить загрузку комментариев'));
  expect(await update.findByText('Пока нет комментариев.')).toBeVisible();
  expect(screen.getByText('А запись выступления осталась?')).toBeVisible();
});
