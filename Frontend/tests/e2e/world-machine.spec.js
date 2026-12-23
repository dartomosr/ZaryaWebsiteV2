import { test, expect } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: 'reduce' });

// Название: терминал загружается по запросу, связывает пространства и восстанавливает главную.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: терминал загружается по запросу, связывает пространства и восстанавливает главную.
test('терминал загружается по запросу, связывает пространства и восстанавливает главную', async ({
  page,
  baseURL,
}) => {
  const requests = [];
  page.on('request', (request) => {
    if (
      /\/machine\/|\/Machine-|pixi__js|world-machine\/texts/i.test(
        request.url(),
      )
    ) {
      requests.push(request.url());
    }
  });
  await page.goto(baseURL ?? 'http://127.0.0.1:5173/');
  const trigger = page.getByRole('button', { name: 'Открыть терминал' });
  await trigger.hover();
  expect(requests).toHaveLength(0);
  const scroll = await page.evaluate(() => window.scrollY);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Мировая Машина' });
  const button = (name) => dialog.getByRole('button', { name, exact: true });
  const projection = dialog.locator('.wm-pixi canvas');
  await expect(projection).toHaveCount(2);
  const geography = projection.last();
  await expect(geography).toBeVisible();
  expect(
    await geography.evaluate((canvas) => canvas.width >= canvas.clientWidth),
  ).toBe(true);
  await expect(button('Карта Эоса')).toHaveAttribute('aria-pressed', 'true');
  expect(requests.length).toBeGreaterThan(0);
  requests.length = 0;
  await button('Южный пояс').click();
  await dialog
    .getByRole('article', { name: 'Южный пояс' })
    .getByRole('button', { name: /Чёрный Кулак/ })
    .click();
  await expect(geography).toBeHidden();
  await expect(button('Сеть знаний')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    dialog.getByRole('article', { name: 'Чёрный Кулак' }),
  ).toBeVisible();
  await button('Назад').click();
  await expect(geography).toBeVisible();
  await expect(
    dialog.getByRole('article', { name: 'Южный пояс' }),
  ).toBeVisible();
  await button('Общий вид').click();
  await expect(dialog.locator('.wm-pin')).toHaveCount(1);
  await button('Отдалить').click();
  await expect(dialog.getByText(/Отдалите ещё раз/)).toBeVisible();
  await button('Отдалить').click();
  await expect(button('Сеть знаний')).toHaveAttribute('aria-pressed', 'true');
  expect(requests).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
});
