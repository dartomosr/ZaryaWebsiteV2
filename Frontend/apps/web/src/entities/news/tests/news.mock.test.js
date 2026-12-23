// Модуль news.mock.test.js — автоматические проверки.
import { expect, test, vi } from 'vitest';
import { HttpNetworkFrame } from 'msw/experimental';
import { server } from '../../../../../../mocks/server.js';
import { unhandledApi } from '../../../../../../mocks/scenarios.js';
import { newsHandlers } from '../../../../../../mocks/news.js';

const base = 'http://localhost:3000/api/';

// Название: mock возвращает 400 и ошибки параметров.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: mock возвращает 400 и ошибки параметров.
test('mock возвращает 400 и ошибки параметров', async () => {
  const response = await fetch(base + 'news?page=0&pageSize=51');

  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    code: 'INVALID_QUERY',
    errors: {
      page: expect.any(Array),
      pageSize: expect.any(Array),
    },
  });
});
// Название: mock выдаёт обложку отдельным GET-запросом.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: mock выдаёт обложку отдельным GET-запросом.
test('mock выдаёт обложку отдельным GET-запросом', async () => {
  server.use(...newsHandlers(base));
  const response = await fetch(base + 'images/news-photo-39');

  expect(response.headers.get('content-type')).toBe('image/jpeg');
  expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  expect((await fetch(base + 'images/news-photo-30')).status).toBe(404);
});
// Название: неизвестный API-запрос блокируется.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: неизвестный API-запрос блокируется.
test('неизвестный API-запрос блокируется', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(fetch(base + 'unknown')).rejects.toThrow();
  } finally {
    log.mockRestore();
  }
});
// Название: политика пропускает ресурсы Vite и блокирует только выбранный API.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: политика пропускает ресурсы Vite и блокирует только выбранный API.
test('политика пропускает ресурсы Vite и блокирует только выбранный API', async () => {
  const defaults = { error: vi.fn(), warn: vi.fn() };
  const resourceUrls = [
    'http://localhost:3000/@vite/client',
    'http://localhost:3000/src/main.jsx',
    'http://localhost:3000/image.webp',
    'http://other.test/api/news',
  ];

  for (const url of resourceUrls) {
    await policy(url);
  }

  expect(defaults.error).not.toHaveBeenCalled();
  await policy(base + 'unknown');
  expect(defaults.error).toHaveBeenCalledOnce();

  /** @param {string} url */
  async function policy(url) {
    const handler = unhandledApi(base);
    const frame = Object.assign(Object.create(HttpNetworkFrame.prototype), {
      data: { request: new Request(url) },
    });

    if (typeof handler === 'function') {
      await handler({ frame, defaults });
    }
  }
});
