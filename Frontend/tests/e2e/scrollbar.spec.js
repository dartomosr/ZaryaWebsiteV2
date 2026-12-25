// Модуль scrollbar.spec.js — операции раздела e2e.
import { expect, test } from './fixtures.js';

test.use({
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

// Название: короткая страница заполняет окно без сдвига навигации и контента.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: короткая страница заполняет окно без сдвига навигации и контента.
test('короткая страница заполняет окно без сдвига навигации и контента', async ({
  baseURL,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ status: 401 }),
  );
  await page.route('**/api/presskit', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(/\/api\/news(?:[/?]|$)/, (route) =>
    route.fulfill({
      json: Array.from({ length: 9 }, (_, index) => ({
        id: `scrollbar-${index + 1}`,
        title: `Новость ${index + 1}`,
        summary: 'Анонс новости.',
        publishedAt: '2025-12-30T10:25:06Z',
        coverUrl: null,
      })),
    }),
  );

  const layout = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const header = document.querySelector('.site-header');
      const navigation = document.querySelector('.site-header__inner nav');
      const footer = document.querySelector('.site-footer__inner');
      const main = document.querySelector('main');
      if (!header || !navigation || !footer || !main) {
        throw new Error('В каркасе сайта отсутствуют блоки для замера');
      }

      const footerBounds = footer.getBoundingClientRect();
      return {
        canScroll: root.scrollHeight > root.clientHeight,
        hasHorizontalOverflow: root.scrollWidth > root.clientWidth,
        fillsWindow:
          header.getBoundingClientRect().right === window.innerWidth &&
          main.getBoundingClientRect().right === window.innerWidth,
        navigationRight: navigation.getBoundingClientRect().right,
        contentCenter: (footerBounds.left + footerBounds.right) / 2,
      };
    });

  await page.goto(new URL('/news', baseURL ?? 'http://127.0.0.1:5173').href);
  await expect(page.getByRole('link', { name: 'Новость 9' })).toBeVisible();
  const news = await layout();
  expect(news.canScroll).toBe(true);
  expect(news.hasHorizontalOverflow).toBe(false);

  const navigation = page.getByRole('navigation', {
    name: 'Основная навигация',
  });
  await navigation.getByRole('link', { name: 'Вход' }).click();
  await expect(
    page.getByRole('heading', { name: 'Вход в аккаунт', exact: true }),
  ).toBeVisible();
  const login = await layout();
  expect(login.canScroll).toBe(false);
  expect(login.hasHorizontalOverflow).toBe(false);
  expect(login.fillsWindow).toBe(true);
  // При смене полосы прокрутки браузер округляет границы до долей CSS-пикселя.
  expect(
    Math.abs(login.navigationRight - news.navigationRight),
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(login.contentCenter - news.contentCenter),
  ).toBeLessThanOrEqual(0.5);

  await navigation.getByRole('link', { name: 'Новости' }).click();
  await expect(page.getByRole('link', { name: 'Новость 9' })).toBeVisible();
  expect(await layout()).toEqual(news);
});
