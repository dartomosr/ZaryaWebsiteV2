// Модуль updates.spec.js — операции раздела e2e.
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { getResponse } from 'msw';
import { discussionHandlers } from '../../mocks/discussion.js';
import { updatesHandlers } from '../../mocks/updates.js';

test.beforeEach(async ({ page, baseURL }) => {
  const origin = baseURL ?? 'http://127.0.0.1:5173';
  const api = new URL('/api/', origin).href;
  const handlers = [
    ...updatesHandlers(api),
    ...discussionHandlers(api).handlers,
  ];
  await page.route('**/api/images/eos', (route) =>
    route.fulfill({
      path: fileURLToPath(
        new URL('../../mocks/assets/eos.webp', import.meta.url),
      ),
    }),
  );
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ status: 401 }),
  );
  await page.route('**/api/presskit', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(/\/api\/updates(?:[/?]|$)/, async (route) => {
    const url = route.request().url();
    const response = await getResponse(handlers, new Request(url));
    if (!response) {
      throw new Error(`Нет обработчика MSW для ${url}`);
    }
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

// Название: поиск, тема и масштаб сохраняются в адресе и при возврате из выпуска.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: поиск, тема и масштаб сохраняются в адресе и при возврате из выпуска.
test('поиск, тема и масштаб сохраняются в адресе и при возврате из выпуска', async ({
  page,
}) => {
  const input = page.getByRole('searchbox');
  await input.pressSequentially('0.4');
  await expect(input).toHaveValue('0.4');
  await page.getByRole('button', { name: 'Релизы' }).click();
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Изменения' }).click();
  const card = page.locator('[data-update-id="mock-update-3"]');
  await expect(card).toBeVisible();
  const url = page.url();
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
    q: '0.4',
    topic: 'changes',
    scale: 'release',
  });
  await page.reload();
  await expect(page.locator('.updates-timeline > li')).toHaveCount(1);
  await card.getByRole('link').click();
  await page.locator('.publication-page__back').click();
  await expect(page).toHaveURL(url);
  await expect(card).toBeFocused();
  await expect(input).toHaveValue('0.4');
  await expect(page.getByRole('combobox')).toHaveText('Изменения');
  await expect(page.getByRole('button', { name: 'Релизы' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Подробно' }).click();
  await card.getByRole('link', { name: 'Первый обзор Эоса' }).click();
  await expect(page.locator('.publication-page__back')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(card).toBeFocused();
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page.locator('.updates-timeline > li')).toHaveCount(36);
  expect(new URL(page.url()).search).toBe('');
});

// Название: сброс темы отменяет очередь фоновых запросов.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: сброс темы отменяет очередь фоновых запросов.
test('сброс темы отменяет очередь фоновых запросов', async ({ page }) => {
  let count = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/updates/*', async (route) => {
    count++;
    await gate;
    await route.abort();
  });
  try {
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Баланс' }).click();
    await expect.poll(() => count).toBe(4);
    await page.getByRole('button', { name: 'Сбросить' }).click();
    await expect(page.locator('.updates-timeline > li')).toHaveCount(36);
  } finally {
    release();
  }
  await page.unroute('**/api/updates/*');
  expect(count).toBe(4);
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Баланс' }).click();
  await expect(page.getByText('Проверяем темы обновлений…')).toHaveCount(0);
  await expect(page.locator('[data-update-id="mock-update-2"]')).toBeVisible();
});

// Название: подробный вид подгружает ближайшие карточки и сохраняет выбор.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: подробный вид подгружает ближайшие карточки и сохраняет выбор.
test('подробный вид подгружает ближайшие карточки и сохраняет выбор', async ({
  page,
}) => {
  const details = new Set();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/updates/')) {
      details.add(path);
    }
  });
  const compact = page.getByRole('button', { name: 'Компактно' });
  const detailed = page.getByRole('button', { name: 'Подробно' });
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await detailed.click();
  const cards = page.locator('.updates-timeline article');
  await expect(cards.first().getByRole('heading', { level: 3 })).toHaveCount(4);
  await expect(
    cards.first().getByText('Перед выходом доступна сводка снаряжения.'),
  ).toBeVisible();
  expect(details.size).toBeGreaterThan(0);
  expect(details.size).toBeLessThan(await cards.count());
  const target = page.locator('.updates-rail__tick').nth(12);
  await target.click();
  await expect(
    cards.nth(12).locator('.markdown-content').first(),
  ).toBeInViewport();
  await expect(target).toHaveAttribute('aria-current', 'true');
  await page.reload();
  await expect(detailed).toHaveAttribute('aria-pressed', 'true');
  const input = page.getByRole('searchbox');
  await input.fill('0.4.0');
  await expect(
    cards.getByRole('link', { name: 'одноимённом разделе' }),
  ).toHaveAttribute('href', '/materials');
  await compact.click();
  await expect(cards).toHaveCount(0);
  await expect(input).toHaveValue('0.4.0');
  await expect(page.locator('.updates-timeline .update-card')).toHaveCount(1);
});

// Название: у подвала шкала отмечает выбранную подробную карточку.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: у подвала шкала отмечает выбранную подробную карточку.
test('у подвала шкала отмечает выбранную подробную карточку', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Подробно' }).click();
  const ticks = page.locator('.updates-rail__tick');
  const cards = page.locator('.updates-timeline > li');
  const last = (await ticks.count()) - 1;
  for (const index of [last, last - 1, last]) {
    const tick = ticks.nth(index);
    await tick.click();
    const card = cards.nth(index);
    await expect(card).toBeFocused();
    await expect(card.locator('.markdown-content').first()).toBeVisible();
    await expect(tick).toHaveAttribute('aria-current', 'true');
  }
});

// Название: узкий экран сохраняет тему и сводку без доступа к локальному хранилищу.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: узкий экран сохраняет тему и сводку без доступа к локальному хранилищу.
test('узкий экран сохраняет тему и сводку без доступа к локальному хранилищу', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  await page.reload();
  await page.getByRole('searchbox').fill('1.0');
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Нововведения' }).click();
  await page.getByRole('button', { name: 'Подробно' }).click();
  const card = page.locator('.updates-timeline article');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading', { level: 3 })).toHaveCount(4);
  await expect(page.getByRole('combobox')).toHaveText('Нововведения');
  await expect(page.getByRole('searchbox')).toHaveValue('1.0');
  const summary = card.locator('.detailed-update__summary');
  await expect(summary).toBeVisible();
  expect(
    await summary.evaluate(
      (node) =>
        node.getBoundingClientRect().top -
        node.previousElementSibling.getBoundingClientRect().bottom,
    ),
  ).toBeLessThanOrEqual(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

// Название: после стрелок Enter открывает выпуск под мышью.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: после стрелок Enter открывает выпуск под мышью.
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

// Название: ввод в поиске перестраивает шкалу под неподвижной мышью.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: ввод в поиске перестраивает шкалу под неподвижной мышью.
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

// Название: колесо меняет цель, но не чтение и не центр нониуса.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: колесо меняет цель, но не чтение и не центр нониуса.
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

// Название: при фильтрации патчей обе шкалы ведут к началу доступной ветки.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: при фильтрации патчей обе шкалы ведут к началу доступной ветки.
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

// Название: уход мыши отменяет прицел после переключения с клавиатуры.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: уход мыши отменяет прицел после переключения с клавиатуры.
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
