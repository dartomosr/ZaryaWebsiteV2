import { test as base, expect } from '@playwright/test';
import { getResponse } from 'msw';
import { mockHandlers } from '../../mocks/handlers.js';
import { loadAsset } from '../../mocks/node-assets.js';

export { expect };
export const test = base.extend({
  // Более поздние маршруты конкретного теста имеют приоритет над общими.
  context: async ({ context }, use) => {
    const handlers = new Map();
    await context.route(
      (url) => url.pathname.startsWith('/api/'),
      async (route) => {
        const request = route.request();
        const url = request.url();
        const api = new URL('/api/', url).href;
        if (!handlers.has(api)) {
          handlers.set(api, mockHandlers(api, loadAsset));
        }
        const response = await getResponse(
          handlers.get(api),
          new Request(url, {
            method: request.method(),
            headers: request.headers(),
            body: request.postDataBuffer(),
          }),
        );
        if (!response) {
          await route.abort();
          throw new Error(`Нет обработчика MSW для ${request.method()} ${url}`);
        }
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      },
    );
    // Гостевая сессия без обращения к браузерному sessionStorage из Node.js.
    await context.route('**/api/auth/session', (route) =>
      route.fulfill({ status: 401 }),
    );
    await use(context);
  },
});
