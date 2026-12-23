// Модуль Moderation.test.jsx — автоматические проверки.
import { afterEach, test, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import * as publications from '../../../../mocks/publication-sync.js';
import {
  startMockLogin,
  passChallenge,
  snapshot,
  csrf,
} from '../../../../mocks/login-session.js';
import {
  initialState,
  replaceState,
} from '../../../../mocks/discussion-state.js';
import { auth } from '../shared/api.js';
import App from './App.jsx';

const base = 'http://localhost:3000/api/';
const feed = 'moderation/comments';
const bans = 'moderation/comment-bans';
const target = 'moderation/users/mock-user-001/comment-ban';
const root = 'news-telegram-74-comment-4';
const discussion = 'news/telegram-74/comments';
const message = {
  text: 'Сохраняемый текст',
  rootId: null,
  replyToCommentId: null,
};
// staff — определяет доступ сотрудника.
// Вход: нет параметров.
// Результат: без возвращаемого значения.
function staff() {
  startMockLogin('moderator');
  passChallenge();
}
// read — читает значение из источника.
// Вход: path — путь к ресурсу.
// Результат: Promise — результат операции read.
/** @param {string} path */
async function read(path) {
  const result = await fetch(base + path);
  expect(result.status).toBe(200);
  return result.json();
}
afterEach(() => {
  vi.restoreAllMocks();
  replaceState(initialState());
});

// Название: прямой запрос проверяет роль, 2FA и CSRF.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: прямой запрос проверяет роль, 2FA и CSRF.
test('прямой запрос проверяет роль, 2FA и CSRF', async () => {
  expect((await fetch(base + feed)).status).toBe(401);
  startMockLogin();
  expect((await fetch(base + bans)).status).toBe(403);
  startMockLogin('moderator');
  expect((await fetch(base + feed)).status).toBe(403);
  passChallenge();
  expect((await fetch(base + target, { method: 'DELETE' })).status).toBe(403);
  expect((await fetch(base + feed + '?status=other')).status).toBe(400);
  expect((await fetch(base + feed + '?pageSize=51')).status).toBe(400);
});
// Название: после удаления материала его комментарии недоступны в списке и по ID.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: после удаления материала его комментарии недоступны в списке и по ID.
test('после удаления материала его комментарии недоступны в списке и по ID', async () => {
  staff();
  const path = feed + '/' + root;
  const visible = 'news-telegram-74-comment-0';
  const other = 'news-telegram-73-comment-0';
  const state = initialState();
  state.rows = state.rows.filter((row) =>
    [root, visible, other].includes(row.id),
  );
  replaceState(state);
  await auth.send(path + '/hide', 204, { reason: null });
  const deleted = vi
    .spyOn(publications, 'isDeleted')
    .mockImplementation((kind, id) => kind === 'news' && id === 'telegram-74');

  for (const status of ['all', 'visible', 'hidden']) {
    const page = await read(feed + '?status=' + status + '&pageSize=1');
    expect(page.nextPage).toBeNull();
    expect(page.items).toMatchObject(
      status === 'hidden' ? [] : [{ comment: { id: other } }],
    );
  }
  await expect(auth.send(path + '/restore', 204)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    auth.send(feed + '/' + visible + '/hide', 204, { reason: null }),
  ).rejects.toMatchObject({ status: 404 });
  await auth.send(feed + '/' + other + '/hide', 204, { reason: null });
  await auth.send(feed + '/' + other + '/restore', 204);
  deleted.mockRestore();
  await auth.send(path + '/restore', 204);
});

// Название: скрытие корня оставляет ответы, причина не попадает на сайт, восстановление возвращает текст.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: скрытие корня оставляет ответы, причина не попадает на сайт, восстановление возвращает текст.
test('скрытие корня оставляет ответы, причина не попадает на сайт, восстановление возвращает текст', async () => {
  staff();
  const path = feed + '/' + root;
  await auth.send(path + '/hide', 204, {
    reason: 'Служебное пояснение',
  });
  const publicPage = await read(discussion);
  expect(publicPage.items).toContainEqual(
    expect.objectContaining({
      id: root,
      isPlaceholder: true,
      text: null,
      repliesCount: 1,
    }),
  );
  expect(JSON.stringify(publicPage)).not.toContain('Служебное пояснение');
  expect((await read('comments/' + root + '/replies')).items).toHaveLength(1);
  expect((await read(feed + '?status=hidden')).items).toHaveLength(1);
  expect((await read(feed + '?status=visible')).items).not.toContainEqual(
    expect.objectContaining({ comment: expect.objectContaining({ id: root }) }),
  );
  await auth.send(path + '/restore', 204);
  expect((await read(discussion)).items).toContainEqual(
    expect.objectContaining({
      id: root,
      isPlaceholder: false,
      text: expect.stringMatching(/Хочется увидеть/),
    }),
  );
});
// Название: скрытие ответа убирает его с сайта и меняет счётчик, восстановление возвращает ответ.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: скрытие ответа убирает его с сайта и меняет счётчик, восстановление возвращает ответ.
test('скрытие ответа убирает его с сайта и меняет счётчик, восстановление возвращает ответ', async () => {
  staff();
  const replies = 'comments/' + root + '/replies';
  const item = (await read(replies)).items[0];
  await auth.send(feed + '/' + item.id + '/hide', 204, { reason: null });
  expect((await read(replies)).items).toHaveLength(0);
  expect((await read(discussion)).items).toContainEqual(
    expect.objectContaining({ id: root, repliesCount: 0 }),
  );
  await auth.send(feed + '/' + item.id + '/restore', 204);
  expect((await read(replies)).items).toHaveLength(1);
});
// Название: окончательное стирание автором имеет приоритет над восстановлением.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: окончательное стирание автором имеет приоритет над восстановлением.
test('окончательное стирание автором имеет приоритет над восстановлением', async () => {
  startMockLogin();
  const row = /** @type {{id:string}} */ (
    await auth.send('updates/mock-update-1/comments', 201, message)
  );
  const path = feed + '/' + row.id;
  staff();
  await auth.send(path + '/hide', 204, { reason: null });
  startMockLogin();
  await auth.send('comments/' + row.id, 204, undefined, 'DELETE');
  staff();
  await expect(auth.send(path + '/restore', 200)).rejects.toMatchObject({
    status: 409,
  });
  expect((await read(feed)).items[0]).toMatchObject({
    moderationStatus: 'author_removed',
    comment: { text: null },
    hiddenReason: null,
  });
});
// Название: запрет блокирует публикацию, ответ и правку, оставляя чтение, удаление и профиль.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: запрет блокирует публикацию, ответ и правку, оставляя чтение, удаление и профиль.
test('запрет блокирует публикацию, ответ и правку, оставляя чтение, удаление и профиль', async () => {
  startMockLogin();
  const row = /** @type {{id:string}} */ (
    await auth.send(discussion, 201, message)
  );
  staff();
  await auth.send(target, 200, { expiresAt: null, reason: 'Проверка' }, 'PUT');
  startMockLogin();
  expect(snapshot().capabilities.canComment).toBe(false);
  expect((await read('me')).id).toBe('mock-user-001');
  expect((await read(discussion)).items[0].text).toBe(message.text);
  await expect(auth.send(discussion, 201, message)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    auth.send(discussion, 201, {
      ...message,
      rootId: root,
      replyToCommentId: root,
    }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    auth.send('comments/' + row.id, 200, { text: 'Изменение' }, 'PATCH'),
  ).rejects.toMatchObject({ status: 403 });
  await auth.send('comments/' + row.id, 204, undefined, 'DELETE');
  staff();
  await auth.send(target, 204, undefined, 'DELETE');
  startMockLogin();
  await auth.send(discussion, 201, message);
});
// Название: просроченная дата отклоняется, временный запрет истекает без ручного снятия.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: просроченная дата отклоняется, временный запрет истекает без ручного снятия.
test('просроченная дата отклоняется, временный запрет истекает без ручного снятия', async () => {
  staff();
  await expect(
    auth.send(
      target,
      200,
      { expiresAt: new Date(0).toISOString(), reason: null },
      'PUT',
    ),
  ).rejects.toMatchObject({ status: 422 });
  const now = Date.now();
  await auth.send(
    target,
    200,
    { expiresAt: new Date(now + 60000).toISOString(), reason: null },
    'PUT',
  );
  startMockLogin();
  expect(snapshot().capabilities.canComment).toBe(false);
  vi.spyOn(Date, 'now').mockReturnValue(now + 61000);
  expect(snapshot().capabilities.canComment).toBe(true);
  staff();
  expect((await read(bans)).items).toHaveLength(2);
});
// Название: нельзя подтвердить действие без поля причины, лимит 1000 символов.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: нельзя подтвердить действие без поля причины, лимит 1000 символов.
test('нельзя подтвердить действие без поля причины, лимит 1000 символов', async () => {
  staff();
  const path = base + feed + '/' + root + '/hide';
  for (const payload of [{}, { reason: 'я'.repeat(1001) }]) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    expect(response.status).toBe(422);
  }
});
// Название: ошибка, повтор, пустой фильтр и переходы по страницам.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка, повтор, пустой фильтр и переходы по страницам.
test('ошибка, повтор, пустой фильтр и переходы по страницам', async () => {
  staff();
  server.use(
    http.get(base + feed, () => new HttpResponse(null, { status: 503 }), {
      once: true,
    }),
  );
  render(<App />);
  fireEvent.click(await screen.findByText('Повторить'));
  fireEvent.click(await screen.findByText('Далее'));
  await screen.findByText('Назад');
  fireEvent.click(screen.getByText('Скрытые'));
  await screen.findByText('Нет комментариев с таким статусом.');
  fireEvent.click(screen.getByText('Все'));
  await screen.findByText('Далее');
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'нет такого автора' },
  });
  await screen.findByText('На странице совпадений нет.');
});
// Название: отказ %i скрывает рабочий раздел.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ %i скрывает рабочий раздел.
test.each([401, 403])('отказ %i скрывает рабочий раздел', async (status) => {
  staff();
  server.use(http.get(base + feed, () => new HttpResponse(null, { status })));
  render(<App />);
  await screen.findByText('Доступ не подтверждён');
  expect(screen.queryByRole('navigation')).toBeNull();
});
// Название: стёртый текст не возвращается из старых полей ответа.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: стёртый текст не возвращается из старых полей ответа.
test('стёртый текст не возвращается из старых полей ответа', async () => {
  staff();
  const result = await read(feed);
  const item = result.items[0];
  item.moderationStatus = 'author_removed';
  item.comment.text = 'Скрытые данные';
  server.use(
    http.get(base + feed, () =>
      HttpResponse.json({ ...result, items: [item] }),
    ),
  );
  render(<App />);
  await waitFor(() =>
    expect(screen.getAllByText('Текст недоступен').length).toBeGreaterThan(0),
  );
  expect(screen.queryByText(/Скрытые данные/)).toBeNull();
  expect(screen.queryByText('Восстановить')).toBeNull();
});
