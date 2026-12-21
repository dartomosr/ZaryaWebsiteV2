import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { test, expect, beforeEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import {
  startMockLogin,
  passChallenge,
} from '../../../../mocks/login-session.js';
import {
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
import App from './App.jsx';

const root = 'http://localhost:3000/api/cms/news';
const signal = new AbortController().signal;
beforeEach(() => {
  startMockLogin('admin');
  passChallenge();
  window.history.replaceState({}, '', '/#news/new');
});
test('анонс пропускает заголовок, код и фото и сохраняет текст ссылки', async () => {
  expect(
    await firstParagraph(
      '# Тема\n\n    пример\n\n![Фото](/api/images/map)\n\n**Первый** [абзац](https://example.org).\n\nВторой',
    ),
  ).toBe('Первый абзац.');
});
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
