// Модуль news.test.js — автоматические проверки.
import { expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../../../mocks/server.js';
import { getNews, getNewsPublication, LOAD_ERROR } from '../api/news.js';

const endpoint = 'http://localhost:3000/api/news';
const fields = {
  id: 'a',
  title: 'Заголовок',
  summary: 'Анонс',
  publishedAt: '2025-01-01T00:00:00Z',
};
const card = { ...fields, coverUrl: null };
const article = { ...card, bodyMarkdown: 'Полный текст' };

test('UL-01 параметры по умолчанию и заголовок Accept', async () => {
  server.use(
    http.get(endpoint, ({ request }) => {
      expect(new URL(request.url).search).toBe('?page=1&pageSize=12');
      expect(request.headers.get('accept')).toBe('application/json');
      return HttpResponse.json([card]);
    }),
  );
  expect(await getNews()).toEqual([card]);
});

test('UL-02 границы размера и передача номера страницы', async () => {
  /** @type {string[]} */
  const queries = [];
  server.use(
    http.get(endpoint, ({ request }) => {
      queries.push(new URL(request.url).search);
      return HttpResponse.json(
        new URL(request.url).searchParams.get('pageSize') === '50'
          ? Array.from({ length: 50 }, (_, i) => ({ ...card, id: String(i) }))
          : [],
      );
    }),
  );
  await expect(getNews({ page: 2, pageSize: 1 })).resolves.toEqual([]);
  await expect(getNews({ page: 3, pageSize: 50 })).resolves.toHaveLength(50);
  expect(queries).toEqual(['?page=2&pageSize=1', '?page=3&pageSize=50']);
});

test('UL-03 некорректные параметры отклоняются до запроса', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  try {
    for (const options of [
      { page: 0 },
      { page: 1.5 },
      { page: 2147483648 },
      { page: Number.MAX_SAFE_INTEGER },
      { pageSize: 0 },
      { pageSize: 51 },
      { pageSize: 1.5 },
    ]) {
      await expect(getNews(options)).rejects.toThrow(LOAD_ERROR);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

test('UL-04 адреса обложек, старые даты и смещения в одной ленте', async () => {
  const origin = 'https://api.example.test';
  vi.stubEnv('VITE_API_BASE_URL', origin + '/api/');
  const legacy = {
    ...fields,
    publishedAt: '2025-01-01',
    urlToImage: 'api/images/a',
  };
  const modern = {
    ...card,
    id: 'b',
    coverUrl: '/api/images/b',
    publishedAt: '2026-11-03T13:00:00+03:00',
  };
  const external = {
    ...card,
    id: 'c',
    coverUrl: 'https://cdn.example.test/c.png',
  };
  const relative = { ...card, id: 'd', coverUrl: 'api/images/d' };
  server.use(
    http.get(origin + '/api/news', () =>
      HttpResponse.json([legacy, modern, external, relative]),
    ),
  );
  try {
    expect(await getNews()).toEqual([
      {
        ...fields,
        publishedAt: legacy.publishedAt,
        coverUrl: origin + '/api/images/a',
      },
      { ...modern, coverUrl: origin + '/api/images/b' },
      external,
      { ...relative, coverUrl: origin + '/api/images/d' },
    ]);
  } finally {
    vi.unstubAllEnvs();
  }
});

test('UL-05 структура списка, поля карточки и лимит ответа проверяются', async () => {
  for (const payload of [
    { items: [] },
    [{ ...card, id: '' }],
    [{ ...card, id: '..' }],
    [{ ...card, id: 'x'.repeat(129) }],
    [{ ...card, summary: ' ' }],
    [{ ...card, coverUrl: '' }],
    [{ ...card, coverUrl: 'javascript:alert(1)' }],
    [null],
    [{ ...card, unexpected: true }],
    [{ ...card, title: '' }],
    [{ ...card, publishedAt: '2025-01-01' }],
    [{ ...card, coverUrl: 'invalid url' }],
    [card, card],
  ]) {
    server.use(http.get(endpoint, () => HttpResponse.json(payload)));
    await expect(
      getNews({ pageSize: 1 }),
      JSON.stringify(payload),
    ).rejects.toThrow(LOAD_ERROR);
  }
});

test('UL-06 ошибки HTTP, формата и сети обрабатываются', async () => {
  for (const response of [
    () => new HttpResponse(null, { status: 503 }),
    () => HttpResponse.text('[]'),
    () =>
      new HttpResponse('[', {
        headers: { 'Content-Type': 'application/json' },
      }),
    () => HttpResponse.error(),
  ]) {
    server.use(http.get(endpoint, response));
    await expect(getNews()).rejects.toThrow(LOAD_ERROR);
  }
});

test('UL-07 отмена запроса сохраняет причину прерывания', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(getNews({ signal: controller.signal })).rejects.toMatchObject({
    name: 'AbortError',
  });
});

test('UD-01 некорректный идентификатор возвращает null до запроса', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  try {
    for (const id of ['', '.', '..', 'x'.repeat(129)]) {
      await expect(getNewsPublication(id)).resolves.toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

test('UD-02 идентификатор кодируется, статья без обложки принимается', async () => {
  const id = 'a b' + 'x'.repeat(125);
  server.use(
    http.get(endpoint + '/:id', ({ request }) => {
      expect(new URL(request.url).pathname).toBe(
        '/api/news/a%20b' + 'x'.repeat(125),
      );
      expect(request.headers.get('accept')).toBe('application/json');
      return HttpResponse.json({ ...article, id, coverAlt: 'Лишнее описание' });
    }),
  );
  expect(await getNewsPublication(id)).toEqual({ ...article, id });
});

test('UD-03 описания переносятся только для существующей обложки', async () => {
  const withCover = {
    ...article,
    coverUrl: '/api/images/a',
    coverAlt: 'Описание',
    coverCaption: 'Подпись',
  };
  server.use(http.get(endpoint + '/a', () => HttpResponse.json(withCover)));
  expect(await getNewsPublication('a')).toEqual({
    ...withCover,
    coverUrl: 'http://localhost:3000/api/images/a',
  });
  server.use(
    http.get(endpoint + '/a', () =>
      HttpResponse.json({ ...withCover, coverAlt: ' ', coverCaption: null }),
    ),
  );
  const result = await getNewsPublication('a');
  expect(result).not.toHaveProperty('coverAlt');
  expect(result).not.toHaveProperty('coverCaption');
});

test('UD-04 прежний формат статьи преобразуется в карточку', async () => {
  const legacy = {
    ...fields,
    publishedAt: '2025-01-01',
    urlToImage: '/api/images/a',
  };
  server.use(http.get(endpoint + '/a', () => HttpResponse.json(legacy)));
  expect(await getNewsPublication('a')).toEqual({
    ...fields,
    publishedAt: '2025-01-01',
    coverUrl: 'http://localhost:3000/api/images/a',
  });
});

test('UD-05 статус 404 преобразуется в null', async () => {
  server.use(
    http.get(endpoint + '/a', () => new HttpResponse(null, { status: 404 })),
  );
  await expect(getNewsPublication('a')).resolves.toBeNull();
});

test('UD-06 чужой ID, пустой текст и ошибочные поля отклоняются', async () => {
  for (const payload of [
    null,
    { ...article, id: 'b' },
    { ...article, bodyMarkdown: ' ' },
    { ...article, summary: '' },
  ]) {
    server.use(http.get(endpoint + '/a', () => HttpResponse.json(payload)));
    await expect(getNewsPublication('a')).rejects.toThrow(LOAD_ERROR);
  }
});

test('UD-07 сбои HTTP, формата и сети различаются по типу ошибки', async () => {
  const route = endpoint + '/a';
  for (const response of [
    () => new HttpResponse(null, { status: 503 }),
    () => HttpResponse.text('{}'),
  ]) {
    server.use(http.get(route, response));
    await expect(getNewsPublication('a')).rejects.toThrow(LOAD_ERROR);
  }
  server.use(
    http.get(
      route,
      () =>
        new HttpResponse('{', {
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  );
  await expect(getNewsPublication('a')).rejects.toMatchObject({
    name: 'SyntaxError',
  });
  server.use(http.get(route, () => HttpResponse.error()));
  await expect(getNewsPublication('a')).rejects.toMatchObject({
    name: 'TypeError',
  });
});

test('UD-08 отмена чтения статьи сохраняет AbortError', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    getNewsPublication('a', controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
});
