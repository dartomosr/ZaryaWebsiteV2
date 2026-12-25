// Модуль article-photo.spec.js — операции раздела e2e.
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures.js';
import { newsArticles } from '../../mocks/news-fixtures.js';

// Название: галерея сохраняет положение статьи и листается на компьютере и телефоне.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: галерея сохраняет положение статьи и листается на компьютере и телефоне.
test('галерея сохраняет положение статьи и листается на компьютере и телефоне', async ({
  baseURL,
  page,
}) => {
  const article = newsArticles.find(({ id }) => id === 'telegram-43');
  if (!article) {
    throw new Error('В тестовых данных нет новости «Итоги года»');
  }
  const { id, title, summary, publishedAt, bodyMarkdown, coverId, coverAlt } =
    article;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/presskit', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(/\/api\/news(?:[/?]|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === `/api/news/${id}`) {
      return route.fulfill({
        json: {
          id,
          title,
          summary,
          publishedAt,
          bodyMarkdown,
          coverUrl: new URL(`/api/images/${coverId}`, url).href,
          coverAlt,
          editedAt: null,
          commentsEnabled: false,
        },
      });
    }
    return route.fulfill({ json: [] });
  });
  await page.route(/\/api\/images\/news-photo-\d+$/, (route) => {
    const photoId = new URL(route.request().url()).pathname.split('/').at(-1);
    const asset = new URL(`../../mocks/assets/${photoId}.jpg`, import.meta.url);
    return route.fulfill({ path: fileURLToPath(asset) });
  });

  await page.goto(
    new URL(`/news/${id}`, baseURL ?? 'http://127.0.0.1:5173').href,
  );
  const trigger = page.getByRole('button', { name: /^Открыть обложку/ });
  const mini = trigger.getByRole('img');
  await mini.evaluate((image) => image.decode());
  const miniatureHeight = await mini.evaluate((image) => image.offsetHeight);
  expect(miniatureHeight).toBeLessThanOrEqual(280);

  const mainHeading = page.getByRole('heading', { name: title, level: 1 });
  const headingPosition = () =>
    mainHeading.evaluate((heading) => [
      heading.getBoundingClientRect().left,
      window.scrollY,
    ]);
  const [leftBefore, scrollBefore] = await headingPosition();
  async function expectStablePosition() {
    const [left, scroll] = await headingPosition();
    expect(Math.abs(left - leftBefore)).toBeLessThanOrEqual(0.5);
    expect(scroll).toBe(scrollBefore);
  }
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Просмотр фотографий' });
  const opened = dialog.getByRole('img');
  await expect(opened).toBeVisible();
  await expect
    .poll(() => opened.evaluate((image) => image.offsetHeight))
    .toBeGreaterThan(600);
  await expectStablePosition();
  await expect(dialog.getByRole('status')).toHaveText('1 / 8');

  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('status')).toHaveText('2 / 8');
  await expect(
    dialog.getByText('Активность в канале за 2025 год'),
  ).toBeVisible();
  await expectStablePosition();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectStablePosition();

  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(dialog.getByRole('status')).toHaveText('1 / 8');
  await opened.evaluate((image) => image.decode());

  const imageBounds = await opened.boundingBox();
  if (!imageBounds) {
    throw new Error('В галерее отсутствует кадр');
  }
  const y = Math.round(imageBounds.y + imageBounds.height / 2);
  const start = Math.round(imageBounds.x + imageBounds.width * 0.75);
  const end = Math.round(imageBounds.x + imageBounds.width * 0.25);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: start, y }],
  });
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: end, y }],
  });
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await touch.detach();

  await expect(dialog.getByRole('status')).toHaveText('2 / 8');
  const next = dialog.getByRole('button', { name: 'Следующий кадр' });
  await expect(next).toBeInViewport();
  await next.click();
  await expect(dialog.getByRole('status')).toHaveText('3 / 8');
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
