// Модуль publication.spec.js — операции раздела discussion.
import { test, expect } from '@playwright/test';

// login — начинает аутентификацию пользователя.
// Вход: page — номер страницы от единицы; port — Port; role — назначаемая роль.
// Результат: Promise — без возвращаемого значения.
async function login(page, port, role) {
  await page.goto('http://127.0.0.1:' + port);
  await page.getByLabel('Тестовый аккаунт').selectOption(role);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByLabel('Код подтверждения').fill('123456');
  await page.getByRole('button', { name: 'Подтвердить' }).click();
}
// uploadCover — загружает на сервер обложку.
// Вход: cms — Cms.
// Результат: Promise — результат операции uploadCover.
async function uploadCover(cms) {
  await cms.getByText('Выбрать фото', { exact: false }).first().click();
  await cms.getByRole('button', { name: /Загрузить/ }).click();
  await cms.getByLabel('Выбрать файл').setInputFiles('mocks/assets/map.webp');
  const uploaded = cms.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/cms/media'),
  );
  await cms
    .getByRole('button', { name: 'Загрузить', exact: true })
    .last()
    .click();
  const file = await (await uploaded).json();
  await cms.getByText('Выбрать изображение').click();
  return file;
}

// delayDelivery — откладывает выдачу до выбранного времени.
// Вход: cms — Cms; confirm — Confirm.
// Результат: Promise — значение для вызывающего кода.
async function delayDelivery(cms, confirm) {
  await cms.evaluate(() => {
    const request = window.fetch;
    window.fetch = async (...args) => {
      if (String(args[0]).endsWith('/__zarya/publications')) {
        window.fetch = request;
        return new Response(null, { status: 503 });
      }
      return request(...args);
    };
  });
  await confirm.click();
  await expect(cms.getByText(/Доставка публикаций/)).toBeVisible();
}

// loseResponse — имитирует потерю ответа сервера.
// Вход: cms — Cms; confirm — Confirm; area — Area.
// Результат: Promise — значение для вызывающего кода.
async function loseResponse(cms, confirm, area) {
  // Сервер завершил публикацию, но клиент потерял ответ.
  await cms.evaluate(() => {
    const request = window.fetch;
    window.fetch = async (...args) => {
      const response = await request(...args);
      if (String(args[0]).endsWith('/publish')) {
        window.fetch = request;
        throw new TypeError('Потеря ответа');
      }
      return response;
    };
  });
  const checked = cms.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      new RegExp('/cms/' + area + '/[^/]+$').test(r.url()),
  );
  await confirm.evaluate((button) => {
    button.click();
    button.click();
  });
  expect((await checked).status()).toBe(200);
}

// Название: CMS публикует статью с фото, сохраняя обсуждение и дату при правке.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: CMS публикует статью с фото, сохраняя обсуждение и дату при правке.
test('CMS публикует статью с фото, сохраняя обсуждение и дату при правке', async ({
  page: cms,
  context,
}) => {
  test.setTimeout(90000);
  context.setDefaultTimeout(15000);
  const web = await context.newPage();
  const staff = await context.newPage();
  const home = await context.newPage();
  const title = 'Проверка публикации';
  const comment = 'Комментарий к новой статье';
  const site = 'http://127.0.0.1:5173';
  await login(staff, 5175, 'moderator');
  await login(cms, 5174, 'admin');
  await cms.getByRole('link', { name: 'Новости', exact: true }).click();
  await cms.getByText('Создать новость', { exact: false }).first().click();
  await web.goto(site + '/login');
  await web.getByRole('button', { name: 'Войти', exact: true }).click();
  await web.waitForURL(/profile/);
  await web.goto(site + '/news');
  await home.goto(site);
  const links = web.locator('.news-grid a[href^="/news/"]');
  await web.getByText('Показать ещё', { exact: true }).click();
  await expect(links).toHaveCount(24);
  await web.evaluate(() => window.scrollTo(0, 1200));
  const save = cms.getByText('Сохранить черновик');
  const publish = cms.locator('.news-actions .primary');
  const confirm = cms.locator('.news-confirm .primary');
  const heading = cms.getByLabel('Заголовок', { exact: true });
  await expect(save).toBeDisabled();
  await heading.fill(title);
  await expect(publish).toBeDisabled();
  await save.click();
  await expect(cms.getByText('Черновик сохранён')).toBeVisible();
  await cms.getByLabel('Анонс', { exact: true }).fill('Проверка анонса');
  const file = await uploadCover(cms);
  await cms.getByText('Описание и подпись').click();
  await cms.getByLabel('Подпись обложки').fill('Подпись обложки A');
  await cms.getByText('Исходник', { exact: true }).click();
  await cms
    .locator('.cm-content')
    .fill('Первый абзац.\n\n![Фото](' + file.url + ' "Подпись в тексте")');
  await cms.getByText('Предпросмотр', { exact: true }).click();
  const preview = cms.getByRole('dialog', { name: 'Предпросмотр новости' });
  await expect(preview.getByText('Подпись в тексте')).toBeVisible();
  await expect(preview.getByText('Подпись обложки A')).toBeVisible();
  await cms.keyboard.press('Escape');
  expect((await context.request.get(file.url)).status()).toBe(404);
  await expect(web.getByText(title)).toHaveCount(0);
  await publish.click();
  await cms.getByRole('button', { name: 'Отмена', exact: true }).click();
  await publish.click();
  await loseResponse(cms, confirm, 'news');
  const link = cms.getByRole('link', { name: /Открыть на сайте/ });
  await expect(link).toBeVisible();
  await expect(home.getByText(title, { exact: true }).first()).toBeVisible();
  await expect(web.getByText(title, { exact: true }).first()).toBeVisible();
  expect((await context.request.get(file.url)).status()).toBe(200);
  await expect(links).toHaveCount(24);
  expect(
    await links.evaluateAll((nodes) => new Set(nodes.map((a) => a.href)).size),
  ).toBe(24);
  expect(await web.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await web.goto(await link.getAttribute('href'));
  await expect(web.getByText('Подпись в тексте')).toBeVisible();
  await expect(web.getByText('Подпись обложки A')).toBeVisible();
  const photo = web.locator('article img').first();
  await expect
    .poll(() => photo.evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  const date = await web
    .locator('article time')
    .first()
    .getAttribute('datetime');
  const post = web.getByLabel('Ваш комментарий');
  const like = web.getByRole('button', { name: /^Нравится/ });
  await expect(like).toHaveAccessibleName('Нравится 0');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await post.fill(comment);
  await web.getByRole('button', { name: 'Отправить' }).click();
  await expect(
    staff.getByRole('button', { name: new RegExp(comment) }),
  ).toBeVisible();
  await staff.getByRole('button', { name: new RegExp(comment) }).click();
  await expect(
    staff.getByRole('link', { name: title, exact: true }),
  ).toBeVisible();
  await post.fill('Неотправленный текст');
  const stale = await context.newPage();
  await login(stale, 5174, 'admin');
  await stale.getByRole('link', { name: 'Новости', exact: true }).click();
  await stale.locator('.news-row').filter({ hasText: title }).first().click();
  await expect(stale.getByLabel('Заголовок', { exact: true })).toHaveValue(
    title,
  );
  await cms.setViewportSize({ width: 390, height: 844 });
  await heading.fill(title + ' 2');
  await cms.getByText('Заменить фото').click();
  await cms.getByRole('button', { name: 'eos.webp', exact: true }).click();
  await cms.getByText('Выбрать изображение').click();
  await cms.locator('.cm-content').fill('Вторая версия.');
  await save.click();
  await expect(cms.getByText('Черновик сохранён')).toBeVisible();
  await expect(
    web.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await stale.getByLabel('Заголовок', { exact: true }).fill('Устаревший текст');
  await stale.getByText('Сохранить черновик').click();
  await expect(
    stale.getByText(/Новость изменена в другой вкладке/),
  ).toBeVisible();
  await stale.close();
  await photo.click();
  await expect(web.getByRole('dialog')).toBeVisible();
  await publish.click();
  expect(
    await cms.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await delayDelivery(cms, confirm);
  await expect(
    web.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  expect((await context.request.get(file.url)).status()).toBe(200);
  await expect(cms.getByText(/Доставка публикаций/)).toBeHidden({
    timeout: 10000,
  });
  await expect(
    web.getByRole('heading', { name: title + ' 2', exact: true }),
  ).toBeVisible();
  await expect(web.getByRole('dialog').locator('img').first()).toHaveAttribute(
    'src',
    /images\/eos/,
  );
  await web.keyboard.press('Escape');
  await expect(post).toHaveValue('Неотправленный текст');
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(web.getByText(comment, { exact: true })).toBeVisible();
  await expect(web.locator('article time').first()).toHaveAttribute(
    'datetime',
    date,
  );
  expect((await context.request.get(file.url)).status()).toBe(404);
  await expect(
    staff.getByRole('link', { name: title + ' 2', exact: true }),
  ).toBeVisible();
  await expect(web).toHaveTitle(new RegExp(title + ' 2'));
  await web.reload();
  await expect(web.getByText('Вторая версия.')).toBeVisible();
  await cms.reload();
  await expect(heading).toHaveValue(title + ' 2');
  await expect(publish).toBeDisabled();
});

// Название: выпуск синхронизируется с архивом, главной и открытым обсуждением.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: выпуск синхронизируется с архивом, главной и открытым обсуждением.
test('выпуск синхронизируется с архивом, главной и открытым обсуждением', async ({
  page: cms,
  context,
}) => {
  test.setTimeout(90000);
  context.setDefaultTimeout(15000);
  const web = await context.newPage();
  const staff = await context.newPage();
  const home = await context.newPage();
  const site = 'http://127.0.0.1:5173';
  const title = 'Проверка обновления';
  const comment = 'Комментарий к выпуску';
  await login(staff, 5175, 'moderator');
  await login(cms, 5174, 'admin');
  await cms.getByRole('link', { name: 'Обновления', exact: true }).click();
  await cms
    .getByText(/Создать обновление/)
    .first()
    .click();
  await web.goto(site + '/login');
  await web.getByRole('button', { name: 'Войти', exact: true }).click();
  await web.waitForURL(/profile/);

  await web.goto(site + '/updates');
  await home.goto(site);
  const cards = web.locator('[data-update-id]');
  await expect(web.locator('.updates-rail__tick')).toHaveCount(36);
  const save = cms.getByText('Сохранить черновик');
  const publish = cms.locator('.update-status .primary');
  const confirm = cms.locator('.news-confirm .primary');
  const heading = cms.getByLabel('Название обновления');
  await expect(publish).toBeDisabled();
  await heading.fill(title);
  await cms.getByLabel('Версия', { exact: true }).fill('8.7.3');
  await cms.getByLabel('Краткое описание').fill('Проверка описания');
  await cms.getByLabel('Дата выхода').fill('2026-01-15');
  await expect(publish).toBeDisabled();
  const file = await uploadCover(cms);

  await cms.getByText('Исходник', { exact: true }).click();
  const editors = cms.locator('.cm-content');
  await editors.nth(3).fill('Проверка баланса');
  await editors.nth(1).fill('   ');
  await editors.nth(0).fill('![Фото](' + file.url + ' "Фото выпуска")');
  await cms.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  const preview = cms.getByRole('dialog', { name: 'Предпросмотр обновления' });
  await expect(preview.getByText('Фото выпуска')).toBeVisible();
  await preview
    .locator('.publication-page__section .article-photo__trigger')
    .click();
  await cms.keyboard.press('Escape');
  await expect(preview).toBeVisible();
  await cms.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await cms.setViewportSize({ width: 320, height: 740 });
  expect((await context.request.get(file.url)).status()).toBe(404);
  await expect(web.getByText(title)).toHaveCount(0);
  await publish.click();
  await cms.getByRole('button', { name: 'Отмена', exact: true }).click();
  await publish.click();
  expect(
    await cms.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await loseResponse(cms, confirm, 'updates');
  const link = cms.getByRole('link', { name: /Открыть на сайте/ });
  await expect(link).toBeVisible();
  await expect(home.getByText(title, { exact: true }).first()).toBeVisible();
  await expect(web.getByText(title, { exact: true }).first()).toBeVisible();
  expect((await context.request.get(file.url)).status()).toBe(200);

  await expect(web.locator('.updates-rail__tick')).toHaveCount(37);
  expect(
    await cards.evaluateAll(
      (nodes) => new Set(nodes.map((n) => n.dataset.updateId)).size,
    ),
  ).toBe(37);
  await web.getByRole('searchbox').fill('8.7.3');
  await expect(web.locator('.updates-timeline > li')).toHaveCount(1);
  await web.goto(await link.getAttribute('href'));
  await expect(web.locator('.publication-page__section h2')).toHaveText([
    'Нововведения',
    'Баланс',
  ]);
  await expect(web.getByText('Фото выпуска')).toBeVisible();
  await web
    .locator('.publication-page__section .article-photo__trigger')
    .click();
  await expect(web.getByRole('dialog')).toBeVisible();
  await web.keyboard.press('Escape');
  await expect(
    web.locator('.publication-page__meta time').last(),
  ).toHaveAttribute('datetime', '2026-01-15');
  const date = await web
    .locator('article time')
    .first()
    .getAttribute('datetime');
  const post = web.getByLabel('Ваш комментарий');
  await post.fill(comment);
  await web.getByRole('button', { name: 'Отправить' }).click();
  await expect(
    staff.getByRole('button', { name: new RegExp(comment) }),
  ).toBeVisible();
  await staff.getByRole('button', { name: new RegExp(comment) }).click();
  await expect(
    staff.getByRole('link', { name: title, exact: true }),
  ).toBeVisible();
  const reply = 'Ответ о новой версии';
  await web.getByRole('button', { name: 'Ответить', exact: true }).click();
  await web.getByLabel(/^Ответ для/).fill(reply);
  await web
    .getByRole('group', { name: /Комментарий:/ })
    .getByRole('button', { name: 'Отправить' })
    .click();
  await expect(web.locator('.discussion__toggle')).toContainText('(1)');
  await staff
    .getByRole('button', { name: 'Скрыть комментарий', exact: true })
    .click();
  const dialog = staff.getByRole('dialog');
  await dialog.getByLabel('Причина').fill('Проверка сохранения состояния');
  await dialog.getByRole('button', { name: 'Скрыть', exact: true }).click();
  await expect(web.getByText('Комментарий недоступен')).toBeVisible();
  await post.fill('Неотправленный текст');
  const stale = await context.newPage();
  await login(stale, 5174, 'admin');
  await stale.getByRole('link', { name: 'Обновления', exact: true }).click();
  await stale.locator('.news-row').filter({ hasText: title }).first().click();
  await expect(
    stale.getByLabel('Название обновления', { exact: true }),
  ).toHaveValue(title);
  await cms.setViewportSize({ width: 390, height: 844 });
  await heading.fill(title + ' 2');

  await cms.getByText('Снять обложку').click();
  await editors.first().fill('Вторая версия.');
  await save.click();
  await expect(cms.getByText('Черновик сохранён')).toBeVisible();
  await expect(
    web.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await stale
    .getByLabel('Название обновления', { exact: true })
    .fill('Устаревший текст');
  await stale.getByText('Сохранить черновик').click();
  await expect(
    stale.getByText(/Обновление изменено в другой вкладке/),
  ).toBeVisible();
  await stale.close();
  await publish.click();
  expect(
    await cms.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await delayDelivery(cms, confirm);
  await expect(
    web.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  expect((await context.request.get(file.url)).status()).toBe(200);
  await expect(cms.getByText(/Доставка публикаций/)).toBeHidden({
    timeout: 10000,
  });
  await expect(
    web.getByRole('heading', { name: title + ' 2', exact: true }),
  ).toBeVisible();

  await expect(post).toHaveValue('Неотправленный текст');
  await expect(web.getByText('Комментарий недоступен')).toBeVisible();
  await expect(
    staff.getByText('Проверка сохранения состояния').first(),
  ).toBeVisible();
  await staff
    .getByRole('button', { name: 'Восстановить', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Восстановить', exact: true })
    .click();
  await expect(web.getByText(comment, { exact: true })).toBeVisible();
  await expect(web.locator('.discussion__toggle')).toContainText('(1)');
  await expect(web.locator('article time').first()).toHaveAttribute(
    'datetime',
    date,
  );
  expect((await context.request.get(file.url)).status()).toBe(404);
  await expect(
    staff.getByRole('link', { name: title + ' 2', exact: true }),
  ).toBeVisible();
  await expect(web).toHaveTitle(new RegExp(title + ' 2'));
  await web.reload();
  await expect(web.getByText('Вторая версия.')).toBeVisible();
  await cms.reload();
  await expect(heading).toHaveValue(title + ' 2');
  await expect(publish).toBeDisabled();
});
