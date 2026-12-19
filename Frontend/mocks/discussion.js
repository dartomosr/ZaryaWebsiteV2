import { commentsEnabled, updateSamples } from './updates.js';
import { discussions, initialComments } from './discussion-fixtures.js';
import { http, HttpResponse } from 'msw/http';
import { snapshot, csrf, accounts } from './login-session.js';

import { newsArticles } from './news-fixtures.js';

const headers = { 'Cache-Control': 'no-store' };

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
  if (snapshot().state !== 'active') {
    return failure(401);
  }
  if (request.headers.get('X-CSRF-Token') !== csrf) {
    return failure(403);
  }
  if (
    (request.method === 'PATCH' || request.method === 'POST') &&
    !snapshot().capabilities.canComment
  ) {
    return HttpResponse.json(
      {
        code: 'COMMENT_BANNED',
        message: 'Вам запрещено оставлять комментарии.',
      },
      { status: 403, headers },
    );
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
  /** @type {Map<string,Map<string,string>>} */
  const votes = new Map();
  function myVotes() {
    const id = snapshot().user?.id ?? '';
    let selected = votes.get(id);
    if (!selected) {
      selected = new Map();
      votes.set(id, selected);
    }
    return selected;
  }
  /** @typedef {import('../apps/web/src/pages/publication/model/discussion.js').Message & {materialId:string,materialType:'news'|'update',author:{deleted:boolean}}} Row */
  const updates = updateSamples(baseUrl);
  /** @type {Row[]} */
  const rows = initialComments(updates);
  /** @param {Row[]} list */
  function publicComments(list) {
    return list.map((row) => {
      const profile = accounts.find(
        (a) => !a.deleted && a.profile.id === row.author.id,
      )?.profile;
      if (!profile) {
        return row;
      }
      return {
        ...row,
        author: {
          ...row.author,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
        },
      };
    });
  }
  /** @param {unknown} id */
  function exists(id) {
    return newsArticles.some((article) => article.id === id);
  }
  /** @param {string} id */
  function counts(id) {
    const selected = myVotes().get(id) ?? null;
    return HttpResponse.json(
      {
        myReactionTypeId: selected,
        counts: types.map(({ id: typeId }) => ({
          typeId,
          count:
            (discussions[id]?.[typeId] ?? 0) +
            Array.from(votes.values()).filter((map) => map.get(id) === typeId)
              .length,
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
  /** @param {'news'|'update'} materialType */
  function commentHandlers(materialType) {
    const endpoint = new URL(
      materialType === 'news' ? 'news/:id/comments' : 'updates/:id/comments',
      baseUrl,
    ).href;
    const materials = materialType === 'news' ? newsArticles : updates;
    return [
      http.get(endpoint, ({ request, params }) =>
        materials.some((item) => item.id === params.id)
          ? page(
              request,
              publicComments(
                rows.filter(
                  (row) =>
                    row.materialType === materialType &&
                    row.materialId === params.id &&
                    !row.rootId,
                ),
              ),
            )
          : failure(404),
      ),
      http.post(endpoint, async ({ request, params }) => {
        const error = denied(request);
        if (error) {
          return error;
        }
        if (!materials.some((item) => item.id === params.id)) {
          return failure(404);
        }
        if (materialType === 'update' && !commentsEnabled(String(params.id))) {
          return HttpResponse.json(
            { code: 'COMMENTING_DISABLED', message: 'Комментарии отключены.' },
            { status: 403, headers },
          );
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
            root.materialType !== materialType ||
            root.materialId !== params.id ||
            !target ||
            target.isPlaceholder ||
            (target.rootId ?? target.id) !== root.id
          ) {
            return failure(422);
          }
          root.repliesCount++;
        }
        const profile = snapshot().user;
        if (!profile) {
          return failure(401);
        }
        const row = {
          id: crypto.randomUUID(),
          materialType,
          materialId: String(params.id),
          rootId: root?.id ?? null,
          replyToCommentId: target?.id ?? null,
          author: {
            id: profile.id,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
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
    ];
  }
  /** @param {string} id @param {boolean} erase */
  function deleteContributions(id, erase) {
    votes.delete(id);
    for (const row of rows) {
      if (row.author.id !== id) {
        continue;
      }
      row.author = {
        id: null,
        displayName: 'Удалённый пользователь',
        avatarUrl: null,
        deleted: true,
      };
      if (erase) {
        row.text = null;
        row.isPlaceholder = true;
      }
    }
    for (const row of [...rows]) {
      if (row.rootId && row.isPlaceholder) {
        rows.splice(rows.indexOf(row), 1);
        const root = find(row.rootId);
        if (root) {
          root.repliesCount--;
        }
      }
    }
    for (const row of [...rows]) {
      if (row.isPlaceholder && !row.repliesCount) {
        rows.splice(rows.indexOf(row), 1);
      }
    }
  }
  const handlers = [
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
      myVotes().set(String(params.id), body.typeId);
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
      myVotes().delete(String(params.id));
      return new HttpResponse(null, { status: 204, headers });
    }),
    ...commentHandlers('news'),
    ...commentHandlers('update'),
    http.get(comment + '/replies', ({ request, params }) => {
      const root = find(params.id);
      if (!root || root.rootId) {
        return failure(404);
      }
      return page(
        request,
        publicComments(rows.filter((row) => row.rootId === params.id)),
      );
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
      if (row.author.id !== snapshot().user?.id) {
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
      if (row.author.id !== snapshot().user?.id) {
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
  return { handlers, deleteContributions };
}
