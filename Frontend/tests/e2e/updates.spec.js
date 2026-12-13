import { expect, test } from '@playwright/test';
import { getResponse } from 'msw';
import { updatesHandlers } from '../../mocks/updates.js';

test.beforeEach(async ({ page, baseURL }) => {
  const origin = baseURL ?? 'http://127.0.0.1:5173';
  const handlers = updatesHandlers(new URL('/api/', origin).href);
  await page.route('**/api/presskit', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(/\/api\/updates(?:[/?]|$)/, async (route) => {
    const response = await getResponse(
      handlers,
      new Request(route.request().url()),
    );
    await route.fulfill({
      status: response.status,
      body: await response.text(),
      contentType: 'application/json',
    });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(new URL('/updates', origin).href);
  await expect(page.locator('.updates-rail__tick')).toHaveCount(36);
  await page.evaluate(() => document.fonts.ready);
});

test('после стрелок Enter открывает выпуск под мышью', async ({ page }) => {
  const ticks = page.locator('.updates-rail__tick');
  await ticks.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(ticks.nth(1)).toBeFocused();
  const next = ticks.nth(7);
  await next.hover();
  await expect(next).toBeFocused();
  const id = await next.getAttribute('data-aim-id');
  await page.keyboard.press('Enter');
  await expect(page.locator('.updates-timeline li:focus')).toHaveAttribute(
    'data-update-id',
    id,
  );
  await expect(
    page.locator('.updates-rail__tick[aria-current]'),
  ).toHaveAttribute('data-aim-id', id);
  await expect(page.locator('.updates-timeline')).toHaveAttribute(
    'data-aiming',
    'false',
  );
});

test('ввод в поиске перестраивает шкалу под неподвижной мышью', async ({
  page,
}) => {
  const input = page.getByRole('searchbox');
  await input.focus();
  await page.locator('.updates-rail__tick').nth(6).hover();
  await input.fill('0.8');
  await expect(input).toBeFocused();
  const hovered = page.locator('.updates-rail__tick:hover');
  await expect(hovered.locator('strong')).toBeVisible();
  await expect(page.locator('.updates-detail__focus')).toHaveText(
    await hovered.locator('strong').innerText(),
  );
  await input.fill('0.4.2');
  await expect(page.locator('.updates-rail__tick')).toHaveCount(1);
  await expect(page.locator('.updates-timeline')).toHaveAttribute(
    'data-aiming',
    'false',
  );
  await input.fill('xxx');
  await expect(page.getByRole('status')).toContainText('ничего не найдено');
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page.locator('.updates-rail__tick')).toHaveCount(36);
});

test('колесо меняет цель, но не чтение и не центр нониуса', async ({
  page,
}) => {
  const ticks = page.locator('.updates-rail__tick');
  const detail = page.locator('.updates-detail__focus');
  const rail = page.locator('.updates-rail__scroll');
  await ticks.nth(5).hover();
  await expect(detail).toBeVisible();
  const initial = await detail.innerText();
  const y = await detail.evaluate((e) => e.getBoundingClientRect().top);
  await page.mouse.wheel(0, 420);
  await expect(detail).not.toHaveText(initial);
  await expect(page.locator('.updates-rail__tick:hover strong')).toHaveText(
    await detail.innerText(),
  );
  expect(
    await detail.evaluate((e) => e.getBoundingClientRect().top),
  ).toBeCloseTo(y, 0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Escape');
  await expect.poll(() => rail.evaluate((e) => e.scrollTop)).toBe(0);
  await page.mouse.move(10, 10);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(ticks.last()).toBeInViewport();
  await rail.hover();
  await page.mouse.wheel(0, -3000);
  await expect.poll(() => rail.evaluate((e) => e.scrollTop)).toBe(0);
  await expect(ticks.first()).toBeInViewport({ ratio: 1 });
});

test('при фильтрации патчей обе шкалы ведут к началу доступной ветки', async ({
  page,
}) => {
  await expect(page.getByRole('button', { name: 'Патчи' })).toHaveCount(0);
  // «просмотр» и «проверить» оставляют оба патча без базового релиза.
  await page.getByRole('searchbox').fill('0.4 про');
  await expect(page.locator('.updates-rail__tick')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'Ветка 0.4: перейти к 0.4.0' }),
  ).toHaveCount(0);
  const target = page.getByRole('button', {
    name: 'Ветка 0.4: перейти к 0.4.1',
  });
  const expected = await target.getAttribute('data-aim-id');
  await page.setViewportSize({ width: 320, height: 680 });
  await page
    .getByRole('navigation', { name: 'Переход по веткам' })
    .getByRole('button', { name: '0.4', exact: true })
    .click();
  await expect(page.locator('.updates-timeline li:focus')).toHaveAttribute(
    'data-update-id',
    expected,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('уход мыши отменяет прицел после переключения с клавиатуры', async ({
  page,
}) => {
  const ticks = page.locator('.updates-rail__tick');
  const rail = page.locator('.updates-rail__scroll');
  await ticks.first().focus();
  await page.keyboard.press('End');
  await expect(ticks.last()).toBeFocused();
  await rail.hover();
  await expect(page.locator('.updates-rail__tick:hover')).toBeFocused();
  await page.mouse.move(10, 10);
  await expect(page.locator('.updates-timeline')).toHaveAttribute(
    'data-aiming',
    'false',
  );
  await expect.poll(() => rail.evaluate((e) => e.scrollTop)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
