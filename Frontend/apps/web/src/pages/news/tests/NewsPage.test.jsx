// Модуль NewsPage.test.jsx — автоматические проверки.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import NewsPage from '../ui/NewsPage.jsx';
import { LOAD_ERROR } from '../../../entities/news/index.js';
import { renderWithProviders } from '../../../shared/tests/renderWithProviders.jsx';
import { server } from '../../../../../../mocks/server.js';
import { news, newsHandlers } from '../../../../../../mocks/news.js';

const base = 'http://localhost:3000/api/';

// useScenario — управляет состоянием Scenario.
// Вход: name — имя поля или ресурса.
// Результат: без возвращаемого значения.
/** @param {string} name */
function useScenario(name) {
  server.use(...newsHandlers(base, name));
}

describe('Новости через API и MSW', () => {
  // Название: подгружает страницы и показывает сообщение в конце ленты.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: подгружает страницы и показывает сообщение в конце ленты.
  test('подгружает страницы и показывает сообщение в конце ленты', async () => {
    renderWithProviders(<NewsPage />);

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка');
    expect(screen.getByRole('button')).toBeDisabled();

    await screen.findByText('Новая ЗАРЯ');
    expect(screen.getAllByRole('article')).toHaveLength(12);

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByText('Мир игры');
    expect(screen.getAllByRole('article')).toHaveLength(24);

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByText('Представляем новый (старый) логотип ЗАРИ');
    expect(screen.getAllByRole('article')).toHaveLength(32);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('На этом новости все');
  });

  // Название: показывает пустой список.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: показывает пустой список.
  test('показывает пустой список', async () => {
    useScenario('empty');
    renderWithProviders(<NewsPage />);

    await screen.findByText('Опубликованных новостей пока нет.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Название: ошибка значение из набора допускает повторную загрузку.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: ошибка каждое значение из набора допускает повторную загрузку.
  test.each(['error', 'network-error'])(
    'ошибка %s допускает повторную загрузку',
    async (name) => {
      useScenario(name);
      renderWithProviders(<NewsPage />);

      expect(await screen.findByRole('alert')).toHaveTextContent(LOAD_ERROR);
      useScenario('default');
      fireEvent.click(
        screen.getByRole('button', { name: 'Повторить попытку' }),
      );
      await screen.findByText('Новая ЗАРЯ');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  // Название: сохраняет карточки и повторяет ту же страницу после ошибки.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: сохраняет карточки и повторяет ту же страницу после ошибки.
  test('сохраняет карточки и повторяет ту же страницу после ошибки', async () => {
    useScenario('next-page-error');
    renderWithProviders(<NewsPage />);

    await screen.findByText('Новая ЗАРЯ');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByRole('alert');
    expect(screen.getAllByRole('article')).toHaveLength(12);
    useScenario('default');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить попытку' }));
    await screen.findByText('Рабочий процесс');
    expect(screen.getAllByRole('article')).toHaveLength(24);
  });

  // Название: во время следующего запроса сохраняет карточки и блокирует повторные клики.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: во время следующего запроса сохраняет карточки и блокирует повторные клики.
  test('во время следующего запроса сохраняет карточки и блокирует повторные клики', async () => {
    renderWithProviders(<NewsPage />);
    await screen.findByText('Новая ЗАРЯ');

    useScenario('slow');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => expect(screen.getByRole('button')).toBeDisabled());
    expect(screen.getAllByRole('article')).toHaveLength(12);
    await screen.findByText('Рабочий процесс', {}, { timeout: 3000 });
  });

  // Название: не отображает неподходящий ответ как успешную загрузку.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: не отображает неподходящий ответ как успешную загрузку.
  test('не отображает неподходящий ответ как успешную загрузку', async () => {
    server.use(http.get(base + 'news', () => HttpResponse.json({ items: [] })));
    renderWithProviders(<NewsPage />);

    await screen.findByRole('alert');
  });

  // Название: отменяет запрос при уходе со страницы.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: отменяет запрос при уходе со страницы.
  test('отменяет запрос при уходе со страницы', async () => {
    let aborted = false;
    let started = false;

    server.use(
      http.get(base + 'news', async ({ request }) => {
        request.signal.addEventListener('abort', () => {
          aborted = true;
        });
        started = true;

        await delay(100);

        return HttpResponse.json([]);
      }),
    );

    const view = renderWithProviders(<NewsPage />);
    await waitFor(() => expect(started).toBe(true));

    view.unmount();
    await waitFor(() => expect(aborted).toBe(true));
  });

  // Название: не теряет данные из-за повторного эффекта StrictMode.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: не теряет данные из-за повторного эффекта StrictMode.
  test('не теряет данные из-за повторного эффекта StrictMode', async () => {
    const { StrictMode } = await import('react');
    renderWithProviders(
      <StrictMode>
        <NewsPage />
      </StrictMode>,
    );

    await screen.findByText('Новая ЗАРЯ');
    expect(screen.getAllByRole('article')).toHaveLength(12);
  });

  // Название: после полной страницы запрашивает пустую только по клику и скрывает кнопку.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: после полной страницы запрашивает пустую только по клику и скрывает кнопку.
  test('после полной страницы запрашивает пустую только по клику и скрывает кнопку', async () => {
    const pages = /** @type {number[]} */ ([]);

    server.use(
      http.get(base + 'news', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        pages.push(page);
        return HttpResponse.json(page === 1 ? news.slice(0, 12) : []);
      }),
    );
    renderWithProviders(<NewsPage />);

    await screen.findByText('Новая ЗАРЯ');
    expect(pages).toEqual([1]);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() =>
      expect(screen.queryByRole('button')).not.toBeInTheDocument(),
    );
    expect(pages).toEqual([1, 2]);
    expect(screen.getAllByRole('article')).toHaveLength(12);
  });

  // Название: не добавляет повторные id внутри страницы и между страницами.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: не добавляет повторные id внутри страницы и между страницами.
  test('не добавляет повторные id внутри страницы и между страницами', async () => {
    server.use(
      http.get(base + 'news', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        const pageItems =
          page === 1 ? news.slice(0, 12) : [news[0], news[12], news[12]];

        return HttpResponse.json(pageItems);
      }),
    );
    renderWithProviders(<NewsPage />);
    await screen.findByText('Новая ЗАРЯ');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByText('Рабочий процесс');
    expect(screen.getAllByRole('article')).toHaveLength(13);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Название: повторные клики отправляют только один запрос следующей страницы.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: повторные клики отправляют только один запрос следующей страницы.
  test('повторные клики отправляют только один запрос следующей страницы', async () => {
    renderWithProviders(<NewsPage />);
    await screen.findByText('Новая ЗАРЯ');
    let requests = 0;

    server.use(
      http.get(base + 'news', async () => {
        requests += 1;
        await delay(50);
        return HttpResponse.json(news.slice(12, 24));
      }),
    );

    const button = screen.getByRole('button', { name: 'Показать ещё' });
    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByText('Рабочий процесс');
    expect(requests).toBe(1);
  });

  // Название: оформляет новость без обложки заголовком и анонсом на градиенте.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: оформляет новость без обложки заголовком и анонсом на градиенте.
  test('оформляет новость без обложки заголовком и анонсом на градиенте', async () => {
    server.use(
      http.get(base + 'news', () =>
        HttpResponse.json([{ ...news[0], coverUrl: null }]),
      ),
    );

    const view = renderWithProviders(<NewsPage />);
    await screen.findByText('Новая ЗАРЯ');
    expect(view.container.querySelector('.news-card__cover img')).toBeNull();
    const cover = view.container.querySelector('.news-card__fallback');
    expect(cover).toHaveAttribute('data-title', 'Новая ЗАРЯ');
    expect(cover).toHaveAttribute('data-preview', news[0].summary);
    expect(cover).toHaveAttribute('aria-hidden', 'true');
  });

  // Название: загружает обложку с другого origin и при ошибке оставляет оформление карточки.
  // Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
  // Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
  // Результат: загружает обложку с другого origin и при ошибке оставляет оформление карточки.
  test('загружает обложку с другого origin и при ошибке оставляет оформление карточки', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/');
    server.use(
      http.get('https://api.example.test/api/news', () =>
        HttpResponse.json([news[0]]),
      ),
    );

    try {
      const view = renderWithProviders(<NewsPage />);
      await screen.findByText('Новая ЗАРЯ');
      const image = view.container.querySelector('img');

      if (!image) {
        throw new Error('Обложка не найдена');
      }

      expect(image).toHaveAttribute(
        'src',
        'https://api.example.test/api/images/news-photo-39',
      );
      expect(image).toHaveAttribute('loading', 'lazy');

      fireEvent.error(image);
      expect(image).not.toBeVisible();
      expect(
        view.container.querySelector('.news-card__fallback'),
      ).toBeVisible();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
