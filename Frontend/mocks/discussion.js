import { discussions, initialComments } from './discussion-fixtures.js';
import { http, HttpResponse } from 'msw/http';
import { profile, readExpiry } from './login-session.js';
import { newsArticles } from './news-fixtures.js';

const headers = { 'Cache-Control': 'no-store' };
const token = 'mock-discussion-csrf';
/** @type {{id:"like"|"dislike",label:string,iconKey:string}[]} */
const types = [
  { id: 'like', label: 'Нравится', iconKey: 'like' },
  { id: 'dislike', label: 'Не нравится', iconKey: 'dislike' },
];

/** @param {number} status */
function failure(status) {
  return HttpResponse.json(
    { code: 'REQUEST_FAILED', message: 'Запрос отклонён.' },
    { status, headers },
  );
}
/** @param {Request} request */
function denied(request) {
  if (!readExpiry()) {
    return failure(401);
  }
  if (request.headers.get('X-CSRF-Token') !== token) {
    return failure(403);
  }
  return null;
}

/** @param {Request} request @param {object[]} list */
function page(request, list) {
  const query = new URL(request.url).searchParams;
  const number = Number(query.get('page') ?? 1);
  const size = Number(query.get('pageSize') ?? 10);
  if (
    !Number.isInteger(number) ||
    number < 1 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 50
  ) {
    return failure(400);
  }
  return HttpResponse.json({
    items: list.slice((number - 1) * size, number * size),
    page: number,
    pageSize: size,
    nextPage: list.length > number * size ? number + 1 : null,
  });
}

/** @param {string} baseUrl */
export function discussionHandlers(baseUrl) {
  const news = new URL('news/:id', baseUrl).href;
  const comment = new URL('comments/:id', baseUrl).href;
  /** @type {Map<string,string>} */
  const votes = new Map();
  /** @typedef {import('../apps/web/src/pages/publication/model/discussion.js').Message & {materialId:string,materialType:'news'}} Row */
  /** @type {Row[]} */
  const rows = initialComments();
  /** @param {unknown} id */
  function exists(id) {
    return newsArticles.some((article) => article.id === id);
  }
  /** @param {string} id */
  function counts(id) {
    const selected = readExpiry() ? (votes.get(id) ?? null) : null;
    return HttpResponse.json(
      {
        myReactionTypeId: selected,
        counts: types.map(({ id: typeId }) => ({
          typeId,
          count:
            (discussions[id]?.[typeId] ?? 0) + Number(votes.get(id) === typeId),
        })),
      },
      { headers },
    );
  }
  /** @param {unknown} id */
  function find(id) {
    return rows.find((row) => row.id === id);
  }
  /** @param {unknown} value @returns {value is string} */
  function valid(value) {
    return (
      typeof value === 'string' &&
      value.trim().length > 0 &&
      value.length <= 1000
    );
  }
  return [
    http.get(new URL('auth/csrf', baseUrl).href, () =>
      HttpResponse.json({ token }, { headers }),
    ),
    http.get(new URL('reactions/types', baseUrl).href, () =>
      HttpResponse.json({ items: types }),
    ),
    http.get(news + '/reactions', ({ params }) =>
      exists(params.id) ? counts(String(params.id)) : failure(404),
    ),
    http.put(news + '/reaction', async ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      if (!exists(params.id)) {
        return failure(404);
      }
      const body = await request.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !('typeId' in body) ||
        typeof body.typeId !== 'string' ||
        !types.some((type) => type.id === body.typeId)
      ) {
        return failure(422);
      }
      votes.set(String(params.id), body.typeId);
      return counts(String(params.id));
    }),
    http.delete(news + '/reaction', ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      if (!exists(params.id)) {
        return failure(404);
      }
      votes.delete(String(params.id));
      return new HttpResponse(null, { status: 204, headers });
    }),
    http.get(news + '/comments', ({ request, params }) =>
      exists(params.id)
        ? page(
            request,
            rows.filter((row) => row.materialId === params.id && !row.rootId),
          )
        : failure(404),
    ),
    http.get(comment + '/replies', ({ request, params }) => {
      const root = find(params.id);
      if (!root || root.rootId) {
        return failure(404);
      }
      return page(
        request,
        rows.filter((row) => row.rootId === params.id),
      );
    }),
    http.post(news + '/comments', async ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      if (!exists(params.id)) {
        return failure(404);
      }
      const body = await request.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !('text' in body) ||
        !valid(body.text) ||
        !('rootId' in body) ||
        !('replyToCommentId' in body)
      ) {
        return failure(422);
      }
      const root = find(body.rootId);
      const target = find(body.replyToCommentId);
      if (body.rootId !== null || body.replyToCommentId !== null) {
        if (
          !root ||
          root.rootId ||
          root.materialId !== params.id ||
          !target ||
          target.isPlaceholder ||
          (target.rootId ?? target.id) !== root.id
        ) {
          return failure(422);
        }
        root.repliesCount++;
      }
      const row = {
        id: crypto.randomUUID(),
        materialType: /** @type {const} */ ('news'),
        materialId: String(params.id),
        rootId: root?.id ?? null,
        replyToCommentId: target?.id ?? null,
        author: {
          id: profile.id,
          displayName: profile.displayName,
          avatarUrl: null,
          deleted: false,
        },
        text: body.text,
        createdAt: new Date().toISOString(),
        editedAt: null,
        isPlaceholder: false,
        repliesCount: 0,
      };
      rows.unshift(row);
      return HttpResponse.json(row, { status: 201, headers });
    }),
    http.patch(comment, async ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const row = find(params.id);
      if (!row || row.isPlaceholder) {
        return failure(404);
      }
      if (row.author.id !== profile.id) {
        return failure(403);
      }
      const body = await request.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !('text' in body) ||
        !valid(body.text)
      ) {
        return failure(422);
      }
      row.text = body.text;
      row.editedAt = new Date().toISOString();
      return HttpResponse.json(row, { headers });
    }),
    http.delete(comment, ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const row = find(params.id);
      if (!row || row.isPlaceholder) {
        return failure(404);
      }
      if (row.author.id !== profile.id) {
        return failure(403);
      }
      if (row.repliesCount) {
        row.isPlaceholder = true;
        row.text = null;
      } else {
        rows.splice(rows.indexOf(row), 1);
        const root = find(row.rootId);
        if (root) {
          root.repliesCount--;
          if (!root.repliesCount && root.isPlaceholder) {
            rows.splice(rows.indexOf(root), 1);
          }
        }
      }
      return new HttpResponse(null, { status: 204, headers });
    }),
  ];
}
