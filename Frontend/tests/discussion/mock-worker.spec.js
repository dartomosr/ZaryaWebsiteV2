// Модуль mock-worker.spec.js — операции раздела discussion.
import { expect, test } from '@playwright/test';

// Название: MSW восстанавливает сессию после остановки воркера без F5.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: MSW восстанавливает сессию после остановки воркера без F5.
test('MSW восстанавливает сессию после остановки воркера без F5', async ({
  page,
  context,
}) => {
  const origin = 'http://127.0.0.1:5173';
  const session = origin + '/api/auth/session';
  const cdp = await context.newCDPSession(page);
  const activated = new Promise((resolve) => {
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      const worker = versions.find(
        (version) =>
          version.scriptURL === origin + '/mockServiceWorker.js' &&
          version.status === 'activated',
      );
      if (worker) {
        resolve(worker.versionId);
      }
    });
  });
  await cdp.send('ServiceWorker.enable');
  const initial = page.waitForResponse(
    (response) => response.url() === session && response.fromServiceWorker(),
  );
  await page.goto(origin);
  const expected = await (await initial).json();
  await cdp.send('ServiceWorker.stopWorker', { versionId: await activated });

  // Запрос вне браузера должен остановиться до прокси Vite.
  const missed = await context.request.get(session);
  expect(missed.status()).toBe(503);
  expect(await missed.text()).toContain('MSW');

  await expect
    .poll(
      async () => {
        return page.evaluate(async (url) => {
          const response = await fetch(url);
          return response.ok ? response.json() : response.status;
        }, session);
      },
      { timeout: 12000, intervals: [1000] },
    )
    .toEqual(expected);
});
