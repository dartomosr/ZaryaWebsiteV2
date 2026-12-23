// Модуль News.test.jsx — автоматические проверки.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { test, expect, beforeEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import {
  startMockLogin,
  passChallenge,
} from '../../../../mocks/login-session.js';
import {
  scheduleNews,
  changeNewsState,
  publishNews,
  getNews,
  saveNews,
  listNews,
} from '../pages/news/api/news.js';
import {
  fields,
  firstParagraph,
  payload,
} from '../pages/news/model/newsDraft.js';
import { listReferences } from '../shared/media/api/media.js';
import { auth } from '../shared/api.js';
import { saveUpdate, publishUpdate } from '../pages/updates/api.js';
import { Management } from '../shared/Management.jsx';
import App from './App.jsx';

const root = 'http://localhost:3000/api/cms/news';
const signal = new AbortController().signal;
beforeEach(() => {
  startMockLogin('admin');
  passChallenge();
  window.history.replaceState({}, '', '/#news/new');
});
// Название: анонс пропускает заголовок, код и фото и сохраняет текст ссылки.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: анонс пропускает заголовок, код и фото и сохраняет текст ссылки.
test('анонс пропускает заголовок, код и фото и сохраняет текст ссылки', async () => {
  expect(
    await firstParagraph(
      '# Тема\n\n    пример\n\n![Фото](/api/images/map)\n\n**Первый** [абзац](https://example.org).\n\nВторой',
    ),
  ).toBe('Первый абзац.');
});
// Название: черновик замещается полностью, неверная версия отклоняется.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: черновик замещается полностью, неверная версия отклоняется.
test('черновик замещается полностью, неверная версия отклоняется', async () => {
  const first = await saveNews({
    title: 'Начало',
    coverMediaId: 'map',
    coverCaption: 'Подпись',
  });
  const second = await saveNews({ summary: 'Только анонс' }, first);
  expect(second.item.editVersion).toBe(2);
  expect((await getNews(first.item.id, signal)).item.draft).toEqual({
    summary: 'Только анонс',
  });
  await expect(saveNews({ title: 'Устаревший' }, first)).rejects.toMatchObject({
    status: 412,
  });
  expect((await listNews('page=1&status=draft', signal)).items[0]).toEqual(
    second.item,
  );
});
// Название: опубликованная статья сохраняет обложку и прежний публичный текст.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: опубликованная статья сохраняет обложку и прежний публичный текст.
test('опубликованная статья сохраняет обложку и прежний публичный текст', async () => {
  const first = await getNews('telegram-74', signal);
  const form = fields(first.item);
  expect(form.coverMediaId).toBe('news-photo-39');
  const changed = await saveNews(
    payload({ ...form, title: 'Ещё не опубликовано' }),
    first,
  );
  expect(changed.item.status).toBe('published');
  expect(changed.item.published).toEqual(first.item.published);
  const response = await fetch('http://localhost:3000/api/news/telegram-74');
  expect((await response.json()).title).toBe('Новая ЗАРЯ');
  expect(fields((await getNews(first.item.id, signal)).item).title).toBe(
    'Ещё не опубликовано',
  );
});
// Название: MSW проверяет права, токен, If-Match и ссылки на изображения.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: MSW проверяет права, токен, If-Match и ссылки на изображения.
test('MSW проверяет права, токен, If-Match и ссылки на изображения', async () => {
  expect((await fetch(root, { method: 'POST' })).status).toBe(403);
  const headers = {
    'X-CSRF-Token': await auth.getCsrfToken(),
    'Content-Type': 'application/json',
  };
  const url = root + '/telegram-74/draft';
  expect(
    (await fetch(url, { headers, method: 'PUT', body: '{}' })).status,
  ).toBe(428);
  expect(
    (
      await fetch(url, {
        headers: { ...headers, 'If-Match': '*' },
        method: 'PUT',
        body: '{}',
      })
    ).status,
  ).toBe(400);
  await expect(
    saveNews({ bodyMarkdown: '![Нет](/api/images/missing)' }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(saveNews({ coverMediaId: 'missing' })).rejects.toMatchObject({
    status: 422,
  });
  const record = await saveNews({
    bodyMarkdown:
      '`![](/api/images/missing)`\n\n![Фото][ref]\n\n[ref]: /api/images/map',
  });
  expect(await listReferences('map', signal)).toContainEqual(
    expect.objectContaining({ resourceId: record.item.id, scope: 'draft' }),
  );
  startMockLogin('moderator');
  passChallenge();
  await expect(getNews(record.item.id, signal)).rejects.toMatchObject({
    status: 403,
  });
});
// Название: ошибка сохранения сохраняет ввод, Ctrl+S создаёт одну запись и меняет адрес.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка сохранения сохраняет ввод, Ctrl+S создаёт одну запись и меняет адрес.
test('ошибка сохранения сохраняет ввод, Ctrl+S создаёт одну запись и меняет адрес', async () => {
  server.use(
    http.post(
      root,
      () => HttpResponse.json({ message: 'Нет места' }, { status: 503 }),
      { once: true },
    ),
  );
  render(<App />);
  const input = await screen.findByLabelText(
    'Заголовок',
    {},
    { timeout: 4000 },
  );
  fireEvent.change(input, { target: { value: 'Рабочая запись' } });
  fireEvent.click(screen.getByText('Сохранить черновик'));
  await screen.findByText('Нет места');
  expect(input).toHaveValue('Рабочая запись');
  const spy = vi.spyOn(globalThis, 'fetch');
  try {
    fireEvent.keyDown(input, { ctrlKey: true, code: 'KeyS' });
    fireEvent.keyDown(input, { ctrlKey: true, code: 'KeyS' });
    await screen.findByText('Черновик сохранён');
    expect(spy.mock.calls.filter(([url]) => String(url) === root)).toHaveLength(
      1,
    );
    expect(window.location.hash).toMatch(/^#news\/[a-f0-9-]+$/);
    fireEvent.change(input, { target: { value: 'Второй вариант' } });
    fireEvent.click(screen.getByText('Сохранить черновик'));
    await screen.findByText('Черновик сохранён');
    expect(
      (await getNews(window.location.hash.slice(6), signal)).item.editVersion,
    ).toBe(2);
  } finally {
    spy.mockRestore();
  }
});
// Название: отзыв доступа во время сохранения закрывает форму.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отзыв доступа во время сохранения закрывает форму.
test('отзыв доступа во время сохранения закрывает форму', async () => {
  server.use(http.post(root, () => new HttpResponse(null, { status: 403 })));
  render(<App />);
  expect(await screen.findByText('Сохранить черновик')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Заголовок'), {
    target: { value: 'Запись' },
  });
  fireEvent.click(screen.getByText('Сохранить черновик'));
  await waitFor(() => expect(screen.queryByLabelText('Заголовок')).toBeNull());
  await screen.findByText('Доступ не подтверждён');
});

const complete = {
  title: 'Публикация',
  summary: 'Анонс',
  bodyMarkdown: 'Текст',
};

// Название: публикация требует права, актуальный непустой черновик и доступные фото.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: публикация требует права, актуальный непустой черновик и доступные фото.
test('публикация требует права, актуальный непустой черновик и доступные фото', async () => {
  for (const bodyMarkdown of [
    '   ',
    '![внешнее](https://other.invalid/image.jpg)',
  ]) {
    const record = await saveNews({ ...complete, bodyMarkdown });
    await expect(publishNews(record)).rejects.toMatchObject({ status: 422 });
  }
  const first = await saveNews(complete);
  const second = await saveNews({ ...complete, title: 'Исправление' }, first);
  await expect(publishNews(first)).rejects.toMatchObject({ status: 412 });
  const result = await publishNews(second);
  expect(result.item).toMatchObject({
    draft: null,
    status: 'published',
    editVersion: 3,
  });
  await expect(publishNews(second)).rejects.toMatchObject({ status: 412 });
  await expect(publishNews(result)).rejects.toMatchObject({ status: 409 });
  startMockLogin('moderator');
  passChallenge();
  await expect(publishNews(result)).rejects.toMatchObject({ status: 403 });
});

// Название: исправление старой новости не поднимает её в ленте.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: исправление старой новости не поднимает её в ленте.
test('исправление старой новости не поднимает её в ленте', async () => {
  const endpoint = 'http://localhost:3000/api/news';
  /** @type {{id:string}[]} */
  const before = await (await fetch(endpoint)).json();
  const old = await getNews('telegram-73', signal);
  const edited = await publishNews(await saveNews(complete, old));
  /** @type {{id:string}[]} */
  const after = await (await fetch(endpoint)).json();
  expect(after[0]).toEqual(before[0]);
  expect(after.findIndex((row) => row.id === old.item.id)).toBe(
    before.findIndex((row) => row.id === old.item.id),
  );
  expect(edited.item.published?.publishedAt).toBe(
    old.item.published?.publishedAt,
  );
});

// Название: снятая новость скрыта вместе с обсуждением, но сохраняет рабочий текст и дату.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: снятая новость скрыта вместе с обсуждением, но сохраняет рабочий текст и дату.
test('снятая новость скрыта вместе с обсуждением, но сохраняет рабочий текст и дату', async () => {
  const initial = await publishNews(await saveNews(complete));
  const id = initial.item.id;
  const url = 'http://localhost:3000/api/news/' + id;
  const draft = await saveNews({ ...complete, title: 'Исправление' }, initial);
  await expect(changeNewsState(initial, 'unpublish')).rejects.toMatchObject({
    status: 412,
  });
  const hidden = await changeNewsState(draft, 'unpublish');
  expect(hidden.item.status).toBe('unpublished');
  expect(hidden.item.draft).toEqual(draft.item.draft);
  expect(hidden.item.editVersion).toBe(draft.item.editVersion + 1);
  expect(
    (await listNews('page=1&status=unpublished', signal)).items,
  ).toContainEqual(hidden.item);
  expect((await fetch(url)).status).toBe(404);
  expect((await fetch(url + '/comments')).status).toBe(404);
  expect(
    await fetch('http://localhost:3000/api/news').then((response) =>
      response.json(),
    ),
  ).not.toContainEqual(expect.objectContaining({ id }));
  await expect(changeNewsState(hidden, 'unpublish')).rejects.toMatchObject({
    status: 409,
  });
  const saved = await saveNews(
    { ...complete, title: 'Правка после снятия' },
    hidden,
  );
  expect(saved.item.status).toBe('unpublished');
  expect((await fetch(url)).status).toBe(404);
  const result = await publishNews(saved);
  expect(result.item.published?.publishedAt).toBe(
    initial.item.published?.publishedAt,
  );
  expect(await (await fetch(url)).json()).toMatchObject({
    title: 'Правка после снятия',
  });
  expect((await fetch(url + '/comments')).status).toBe(200);
});

// Название: отбрасывание правок сохраняет публикацию, проверяет права и не допускает старую версию.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отбрасывание правок сохраняет публикацию, проверяет права и не допускает старую версию.
test('отбрасывание правок сохраняет публикацию, проверяет права и не допускает старую версию', async () => {
  const first = await saveNews(complete);
  await expect(changeNewsState(first, 'discard')).rejects.toMatchObject({
    status: 409,
  });
  const live = await publishNews(first);
  const draft = await saveNews({ title: 'Другая версия' }, live);
  const result = await changeNewsState(draft, 'discard');
  expect(result.item.published).toEqual(live.item.published);
  expect(result.item.draft).toBeNull();
  expect(result.item.editVersion).toBe(draft.item.editVersion + 1);
  await expect(changeNewsState(draft, 'discard')).rejects.toMatchObject({
    status: 412,
  });
  await expect(changeNewsState(result, 'discard')).rejects.toMatchObject({
    status: 409,
  });
  startMockLogin('moderator');
  passChallenge();
  await expect(changeNewsState(result, 'unpublish')).rejects.toMatchObject({
    status: 403,
  });
});

// Название: планирование проверяет срок, доступность черновика и версию. Перенос отменяет старый выход.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: планирование проверяет срок, доступность черновика и версию. Перенос отменяет старый выход.
test('планирование проверяет срок, доступность черновика и версию. Перенос отменяет старый выход', async () => {
  const initial = await saveNews(complete);
  const id = initial.item.id;
  const url = 'http://localhost:3000/api/news/' + id;
  const now = Date.now();
  const first = new Date(now + 60000).toISOString();
  const next = new Date(now + 120000).toISOString();
  await expect(
    scheduleNews(initial, new Date(now - 1).toISOString()),
  ).rejects.toMatchObject({ status: 422 });
  await expect(scheduleNews(initial, null)).rejects.toMatchObject({
    status: 409,
  });
  const planned = await scheduleNews(initial, first);
  expect(planned.item).toMatchObject({
    status: 'scheduled',
    scheduledAt: first,
    draft: complete,
    published: null,
  });
  expect(
    (await listNews('page=1&status=scheduled', signal)).items,
  ).toContainEqual(planned.item);
  expect((await fetch(url)).status).toBe(404);
  await expect(saveNews(complete, planned)).rejects.toMatchObject({
    status: 409,
  });
  await expect(publishNews(planned)).rejects.toMatchObject({ status: 409 });
  await expect(scheduleNews(initial, next)).rejects.toMatchObject({
    status: 412,
  });
  const draft = await scheduleNews(planned, null);
  expect(draft.item).toMatchObject({
    status: 'draft',
    scheduledAt: null,
    draft: complete,
  });
  const moved = await scheduleNews(draft, next);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 70000);
  try {
    expect((await getNews(id)).item).toEqual(moved.item);
    expect((await fetch(url)).status).toBe(404);
    clock.mockReturnValue(now + 120000);
    const live = await getNews(id);
    expect(live.item).toMatchObject({
      status: 'published',
      scheduledAt: null,
      draft: null,
      editVersion: moved.item.editVersion + 1,
      published: { publishedAt: next },
    });
    expect((await getNews(id)).item).toEqual(live.item);
    await expect(scheduleNews(moved, null)).rejects.toMatchObject({
      status: 412,
    });
    const edited = await saveNews(complete, live);
    await expect(
      scheduleNews(edited, new Date(now + 180000).toISOString()),
    ).rejects.toMatchObject({ status: 409 });
  } finally {
    clock.mockRestore();
  }
});

// Название: выход новости по таймеру открывает прямую ссылку без запроса CMS.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: выход новости по таймеру открывает прямую ссылку без запроса CMS.
test('выход новости по таймеру открывает прямую ссылку без запроса CMS', async () => {
  const initial = await saveNews(complete);
  const url = 'http://localhost:3000/api/news/' + initial.item.id;
  const when = new Date(Date.now() + 500).toISOString();
  await scheduleNews(initial, when);
  await waitFor(async () => expect((await fetch(url)).status).toBe(200), {
    timeout: 2500,
  });
  expect((await getNews(initial.item.id)).item.published?.publishedAt).toBe(
    when,
  );
});

// Название: потерянный ответ планирования сверяется через GET без повтора команды.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: потерянный ответ планирования сверяется через GET без повтора команды.
test('потерянный ответ планирования сверяется через GET без повтора команды', async () => {
  const saved = await saveNews(complete);
  const time = new Date(Date.now() + 60000).toISOString();
  const original = globalThis.fetch;
  let commands = 0;
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const response = await original(input, init);
      if (String(input).endsWith('/publish')) {
        commands += 1;
        throw new TypeError('Ответ потерян');
      }
      return response;
    });
  try {
    const planned = await scheduleNews(saved, time);
    expect(commands).toBe(1);
    expect(planned.item.status).toBe('scheduled');
    await scheduleNews(planned, null);
  } finally {
    spy.mockRestore();
  }
});

// Название: история, обсуждение, корзина и восстановление значение из набора.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: история, обсуждение, корзина и восстановление каждое значение из набора.
test.each(['news', 'updates'])(
  'история, обсуждение, корзина и восстановление %s',
  async (area) => {
    const form = {
      version: '1.0',
      title: 'Первая',
      summary: 'Описание',
      sections: { fixes: 'Текст' },
    };
    const first =
      area === 'news'
        ? await publishNews(await saveNews(complete))
        : await publishUpdate(await saveUpdate(form));
    const url = root.replace('/news', '/' + area) + '/' + first.item.id;
    const token = await auth.getCsrfToken();
    let tag = first.tag;
    /** @param {string} path @param {string} method @param {object} [data] */
    async function send(path, method, data) {
      const response = await fetch(url + path, {
        method,
        headers: {
          'X-CSRF-Token': token,
          'If-Match': tag,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
      if (response.ok) {
        tag = response.headers.get('ETag') ?? tag;
      }
      return response;
    }
    const list = await (
      await fetch(url + '/revisions?page=1&pageSize=10')
    ).json();
    expect(list.items).toHaveLength(1);
    const revision = '/revisions/' + list.items[0].id;
    const initial = await (await fetch(url + revision)).json();
    expect(initial.content.title).toBe(first.item.published?.title);
    const publicUrl = url.replace('/cms/', '/');
    const comments = publicUrl + '/comments';
    async function inFeed() {
      const page = await (
        await fetch(
          publicUrl.slice(0, publicUrl.lastIndexOf('/')) +
            '?page=1&pageSize=50',
        )
      ).json();
      return (page.items ?? page).some(
        /** @param {{id:string}} item */ (item) => item.id === first.item.id,
      );
    }
    function post() {
      return fetch(comments, {
        method: 'POST',
        headers: { 'X-CSRF-Token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Проверка обсуждения',
          rootId: null,
          replyToCommentId: null,
        }),
      });
    }
    expect(await inFeed()).toBe(true);
    expect((await post()).status).toBe(201);

    const closed = await (
      await send('/comments-settings', 'PATCH', { enabled: false })
    ).json();
    expect(closed.commentsEnabled).toBe(false);
    expect((await (await fetch(publicUrl)).json()).commentsEnabled).toBe(false);
    expect((await post()).status).toBe(403);
    expect((await (await fetch(comments)).json()).items).toHaveLength(1);

    const draft = await (await send(revision + '/restore', 'POST')).json();
    expect(draft.draft.title).toBe(initial.content.title);
    expect(draft.status).toBe('published');
    expect((await (await send('', 'DELETE')).json()).status).toBe('trashed');
    expect(await inFeed()).toBe(false);
    expect((await fetch(publicUrl)).status).toBe(404);
    expect((await fetch(comments)).status).toBe(404);
    const bin = await (
      await fetch(
        url.slice(0, url.lastIndexOf('/')) +
          '?status=trashed&page=1&pageSize=50',
      )
    ).json();
    expect(bin.items).toContainEqual(
      expect.objectContaining({ id: first.item.id }),
    );
    const restored = await (await send('/restore', 'POST')).json();
    expect((await fetch(publicUrl)).status).toBe(404);
    expect(restored.status).toBe('draft');
    expect(restored.commentsEnabled).toBe(false);
    expect(
      (await send('/permanent-delete', 'POST', { confirm: true })).status,
    ).toBe(409);
    expect((await send('', 'DELETE')).status).toBe(200);
    expect(
      (await send('/permanent-delete', 'POST', { confirm: false })).status,
    ).toBe(400);
    expect(
      (await send('/permanent-delete', 'POST', { confirm: true })).status,
    ).toBe(204);
    expect((await fetch(url)).status).toBe(404);
    expect((await fetch(url + revision)).status).toBe(404);
  },
);

// Название: сравнение двух редакций и возврат старого текста только в черновик.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: сравнение двух редакций и возврат старого текста только в черновик.
test('сравнение двух редакций и возврат старого текста только в черновик', async () => {
  const first = await publishNews(await saveNews(complete));
  const current = await publishNews(
    await saveNews({ ...complete, title: 'Новая редакция' }, first),
  );
  const refresh = vi.fn();
  render(
    <Management
      area="news"
      item={current.item}
      refresh={refresh}
      deny={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText('Управление и история'));
  fireEvent.click(screen.getByText('История редакций'));
  const [left, right] = await screen.findAllByRole('combobox');
  fireEvent.change(left, { target: { value: String(first.item.editVersion) } });
  await screen.findByText(complete.title);
  fireEvent.change(right, {
    target: { value: String(current.item.editVersion) },
  });
  expect(
    (await screen.findByText('Новая редакция')).closest('section')?.className,
  ).toBe('changed');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    fireEvent.click(screen.getByText('Восстановить первую выбранную редакцию'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const { item } = await getNews(first.item.id);
    expect(item.draft?.title).toBe(complete.title);
    expect(item.published?.title).toBe('Новая редакция');
  } finally {
    confirm.mockRestore();
  }
});
