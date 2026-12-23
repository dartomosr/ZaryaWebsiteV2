// Модуль discussion.js — операции раздела mocks.
import { state, commit, status, visibleReplies } from './discussion-state.js';
import { commentsEnabled, updateSamples } from './updates.js';
import { discussions } from './discussion-fixtures.js';
import { http, HttpResponse } from 'msw/http';
import { snapshot, csrf, accounts } from './login-session.js';

import {
  publicUpdates,
  isHidden,
  publicArticles as newsArticles,
} from './publication-sync.js';

const headers = { 'Cache-Control': 'no-store' };

/** @type {{id:"like"|"dislike",label:string,iconKey:string}[]} */
const types = [
  { id: 'like', label: 'Нравится', iconKey: 'like' },
  { id: 'dislike', label: 'Не нравится', iconKey: 'dislike' },
];

// failure — преобразует ошибочный ответ в сообщение для клиента.
// Вход: status — состояние или код ответа.
// Результат: результат операции failure.
/** @param {number} status */
function failure(status) {
  return HttpResponse.json(
    { code: 'REQUEST_FAILED', message: 'Запрос отклонён.' },
    { status, headers },
  );
}
// denied — обрабатывает отказ в доступе.
// Вход: request — данные обрабатываемого запроса.
// Результат: результат операции denied.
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

// page — выбирает страницу результатов.
// Вход: request — данные обрабатываемого запроса; list — список.
// Результат: результат операции page.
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

// discussionHandlers — подготавливает имитацию обсуждения.
// Вход: baseUrl — Base Url.
// Результат: объект с полями handlers, deleteContributions.
/** @param {string} baseUrl */
export function discussionHandlers(baseUrl) {
  const news = new URL('news/:id', baseUrl).href;
  const comment = new URL('comments/:id', baseUrl).href;
  /** @type {Map<string,Map<string,string>>} */
  const votes = new Map();
  // myVotes — извлекает реакции текущего пользователя.
  // Вход: нет параметров.
  // Результат: результат операции myVotes.
  function myVotes() {
    const id = snapshot().user?.id ?? '';
    let selected = votes.get(id);
    if (!selected) {
      selected = new Map();
      votes.set(id, selected);
    }
    return selected;
  }
  /** @typedef {import('./discussion-state.js').Row} Row */
  const updates = updateSamples(baseUrl);
  // publicComments — отбирает видимые сообщения.
  // Вход: list — список.
  // Результат: результат операции publicComments.
  /** @param {Row[]} list */
  function publicComments(list) {
    return list.flatMap((source) => {
      const repliesCount = source.rootId ? 0 : visibleReplies(source.id).length;
      const row = { ...source, repliesCount };
      if (status(row) !== 'visible') {
        if (!repliesCount) {
          return [];
        }
        return [{ ...row, text: null, isPlaceholder: true }];
      }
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
  // exists — проверяет существование объекта.
  // Вход: id — ключ искомого объекта.
  // Результат: результат операции exists.
  /** @param {unknown} id */
  function exists(id) {
    return newsArticles.some((article) => article.id === id);
  }
  // counts — подсчитывает элементы по группам.
  // Вход: id — ключ искомого объекта.
  // Результат: результат операции counts.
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
  // find — находит запись по условию.
  // Вход: id — ключ искомого объекта.
  // Результат: результат операции find.
  /** @param {unknown} id */
  function find(id) {
    const row = state.rows.find((item) => item.id === id);
    if (row && !isHidden(row.materialType, row.materialId)) {
      return row;
    }
  }
  // valid — проверяет допустимость переданных данных.
  // Вход: value — проверяемое значение.
  // Результат: результат операции valid.
  /** @param {unknown} value @returns {value is string} */
  function valid(value) {
    return (
      typeof value === 'string' &&
      value.trim().length > 0 &&
      value.length <= 1000
    );
  }
  // commentHandlers — обслуживает тестовые операции комментариев.
  // Вход: materialType — материал Type.
  // Результат: результат операции commentHandlers.
  /** @param {'news'|'update'} materialType */
  function commentHandlers(materialType) {
    const endpoint = new URL(
      materialType === 'news' ? 'news/:id/comments' : 'updates/:id/comments',
      baseUrl,
    ).href;
    // available — проверяет доступность операции.
    // Вход: id — ключ искомого объекта.
    // Результат: результат операции available.
    /** @param {unknown} id */
    function available(id) {
      if (isHidden(materialType, String(id))) {
        return false;
      }
      if (materialType === 'news') {
        return exists(id);
      }
      return (
        publicUpdates.has(String(id)) || updates.some((item) => item.id === id)
      );
    }
    return [
      http.get(endpoint, ({ request, params }) =>
        available(params.id)
          ? page(
              request,
              publicComments(
                state.rows.filter(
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
        const body = await request.json().catch(() => null);
        if (!available(params.id)) {
          return failure(404);
        }
        if (
          materialType === 'update'
            ? !commentsEnabled(String(params.id))
            : newsArticles.find((row) => row.id === params.id)
                ?.commentsEnabled === false
        ) {
          return HttpResponse.json(
            { code: 'COMMENTING_DISABLED', message: 'Комментарии отключены.' },
            { status: 403, headers },
          );
        }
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
            status(target) !== 'visible' ||
            (target.rootId ?? target.id) !== root.id
          ) {
            return failure(422);
          }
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
        if (!(await commit({ ...state, rows: [row, ...state.rows] }))) {
          return failure(409);
        }
        return HttpResponse.json(row, { status: 201, headers });
      }),
    ];
  }
  // deleteContributions — удаляет Contributions.
  // Вход: id — ключ искомого объекта; erase — Erase.
  // Результат: Promise — результат операции deleteContributions.
  /** @param {string} id @param {boolean} erase */
  async function deleteContributions(id, erase) {
    const next = structuredClone(state);
    for (const row of next.rows) {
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
        delete next.hidden[row.id];
      }
    }
    next.bans = next.bans.filter((ban) => ban.userId !== id);
    if (!(await commit(next))) {
      return false;
    }
    votes.delete(id);
    return true;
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
      return page(request, publicComments(visibleReplies(root.id)));
    }),
    http.patch(comment, async ({ request, params }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const body = await request.json().catch(() => null);
      const row = find(params.id);
      if (!row || status(row) !== 'visible') {
        return failure(404);
      }
      if (row.author.id !== snapshot().user?.id) {
        return failure(403);
      }
      if (
        !body ||
        typeof body !== 'object' ||
        !('text' in body) ||
        !valid(body.text)
      ) {
        return failure(422);
      }
      const edited = {
        ...row,
        text: body.text,
        editedAt: new Date().toISOString(),
      };
      if (
        !(await commit({
          ...state,
          rows: state.rows.map((item) => (item === row ? edited : item)),
        }))
      ) {
        return failure(409);
      }
      return HttpResponse.json(edited, { headers });
    }),
    http.delete(comment, async ({ request, params }) => {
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
      const next = structuredClone(state);
      const erased = next.rows.find((item) => item.id === row.id);
      if (!erased) {
        return failure(404);
      }
      erased.text = null;
      erased.isPlaceholder = true;
      delete next.hidden[row.id];
      if (!(await commit(next))) {
        return failure(409);
      }
      return new HttpResponse(null, { status: 204, headers });
    }),
  ];
  return { handlers, deleteContributions };
}
