// Модуль news-card.spec.js — операции раздела e2e.
import { expect, test } from '@playwright/test';

// Название: карточка снимает подсветку после клика колёсиком и перетаскивания.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: карточка снимает подсветку после клика колёсиком и перетаскивания.
test('карточка снимает подсветку после клика колёсиком и перетаскивания', async ({
  baseURL,
  context,
  page,
}) => {
  const news = {
    id: 'card-focus',
    title: 'Проверка карточки',
    summary: 'Анонс новости.',
    publishedAt: '2025-12-30T10:25:06Z',
    coverUrl: null,
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await context.route('**/api/presskit', (route) =>
    route.fulfill({ status: 404 }),
  );
  await context.route(/\/api\/news(?:[/?]|$)/, (route) =>
    route.fulfill({
      json: new URL(route.request().url()).pathname.endsWith('/' + news.id)
        ? news
        : [news],
    }),
  );
  await page.goto(new URL('/news', baseURL ?? 'http://127.0.0.1:5173').href);

  const stack = page.locator('.news-card-stack');
  const link = stack.getByRole('link', { name: news.title });
  const sheetOpacity = () =>
    stack.evaluate((element) => getComputedStyle(element, '::before').opacity);

  await stack.hover();
  await expect.poll(sheetOpacity).toBe('0.8');

  const [newTab] = await Promise.all([
    context.waitForEvent('page'),
    stack.click({ button: 'middle' }),
  ]);
  await expect(newTab).toHaveURL(/\/news\/card-focus$/);
  await newTab.close();
  await page.getByRole('heading', { name: 'Новости', exact: true }).hover();
  await expect.poll(sheetOpacity).toBe('0');

  await stack.hover();
  await page.mouse.down();
  await page.mouse.move(10, 290, { steps: 10 });
  await page.mouse.up();
  await page.mouse.move(10, 310);
  await expect.poll(sheetOpacity).toBe('0');

  await page.getByRole('main').focus();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect.poll(sheetOpacity).toBe('0.8');
});
