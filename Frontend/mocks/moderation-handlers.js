// Модуль moderation-handlers.js — операции раздела mocks.
import { http } from 'msw/http';
import { isDeleted } from './publication-sync.js';
import { snapshot, csrf, accounts } from './login-session.js';
import { state, status, active, commit } from './discussion-state.js';
import { fail, ok, empty } from './account-handlers.js';

// denied — обрабатывает отказ в доступе.
// Вход: request — данные обрабатываемого запроса.
// Результат: результат операции denied.
/** @param {Request} request */
function denied(request) {
  const session = snapshot();
  if (session.state === 'anonymous') {
    return fail(401, 'Войдите снова.');
  }
  if (!session.capabilities.canModerate) {
    return fail(403, 'Недостаточно прав.');
  }
  if (
    request.method !== 'GET' &&
    request.headers.get('X-CSRF-Token') !== csrf
  ) {
    return fail(403, 'Требуется подтверждение запроса.');
  }
}

// page — выбирает страницу результатов.
// Вход: params — Params; items — набор записей.
// Результат: результат операции page.
/** @param {URLSearchParams} params @param {object[]} items */
function page(params, items) {
  const page = Number(params.get('page') ?? 1),
    pageSize = Number(params.get('pageSize') ?? 12);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50
  ) {
    return fail(400, 'Проверьте параметры страницы.');
  }
  const end = page * pageSize;
  return ok({
    page,
    pageSize,
    nextPage: items.length > end ? page + 1 : null,
    items: items.slice(end - pageSize, end),
  });
}

// entry — формирует одну запись.
// Вход: row — строка выборки.
// Результат: объект с полями comment, moderationStatus, hiddenAt, hiddenReason.
/** @param {import('./discussion-state.js').Row} row */
function entry(row) {
  const moderationStatus = status(row);
  const hidden = state.hidden[row.id];
  const repliesCount = row.rootId
    ? 0
    : state.rows.filter((item) => item.rootId === row.id && !item.isPlaceholder)
        .length;
  return {
    comment: {
      ...row,
      repliesCount,
      text: row.isPlaceholder ? null : row.text,
    },
    moderationStatus,
    hiddenAt: hidden?.hiddenAt ?? null,
    hiddenReason: hidden?.hiddenReason ?? null,
  };
}
// validReason — проверяет корректность Reason.
// Вход: reason — обоснование действия.
// Результат: результат операции validReason.
/** @param {unknown} reason @returns {reason is string|null} */
function validReason(reason) {
  return (
    reason === null || (typeof reason === 'string' && reason.length <= 1000)
  );
}
// conflict — сообщает о конфликте версий.
// Вход: нет параметров.
// Результат: результат операции conflict.
function conflict() {
  return fail(409, 'Данные изменились. Проверьте актуальный список.');
}

// moderationHandlers — обрабатывает команды тестовой модерации.
// Вход: baseUrl — Base Url.
// Результат: результат операции moderationHandlers.
/** @param {string} baseUrl */
export function moderationHandlers(baseUrl) {
  const comments = new URL('moderation/comments', baseUrl).href;
  const bans = new URL('moderation/comment-bans', baseUrl).href;
  const user = new URL('moderation/users/:userId/comment-ban', baseUrl).href;
  // moderate — применяет решение модератора.
  // Вход: action — выбранное действие.
  // Результат: результат операции moderate.
  /** @param {'hide'|'restore'} action */
  function moderate(action) {
    return http.post(
      comments + '/:id/' + action,
      async ({ params, request }) => {
        const body =
          action === 'hide' ? await request.json().catch(() => null) : null;
        const error = denied(request);
        if (error) {
          return error;
        }
        const row = state.rows.find(
          (item) =>
            item.id === params.id &&
            !isDeleted(item.materialType, item.materialId),
        );
        if (!row) {
          return fail(404, 'Комментарий не найден.');
        }
        if (status(row) !== (action === 'hide' ? 'visible' : 'hidden')) {
          return conflict();
        }
        const hidden = { ...state.hidden };
        if (action === 'hide') {
          if (
            !body ||
            typeof body !== 'object' ||
            !('reason' in body) ||
            !validReason(body.reason)
          ) {
            return fail(422, 'Проверьте причину скрытия.');
          }
          hidden[row.id] = {
            hiddenAt: new Date().toISOString(),
            hiddenReason: body.reason,
          };
        } else {
          delete hidden[row.id];
        }
        if (!(await commit({ ...state, hidden }))) {
          return conflict();
        }
        return empty();
      },
    );
  }
  return [
    http.get(comments, ({ request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const query = new URL(request.url).searchParams;
      const filter = query.get('status') ?? 'all';
      if (!['all', 'visible', 'hidden'].includes(filter)) {
        return fail(400, 'Неизвестный статус.');
      }
      const list = state.rows
        .filter((item) => !isDeleted(item.materialType, item.materialId))
        .filter((item) => filter === 'all' || status(item) === filter)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return page(query, list.map(entry));
    }),
    moderate('hide'),
    moderate('restore'),
    http.get(
      bans,
      ({ request }) =>
        denied(request) ??
        page(new URL(request.url).searchParams, state.bans.filter(active)),
    ),
    http.put(user, async ({ params, request }) => {
      const body = await request.json().catch(() => null);
      const error = denied(request);
      if (error) {
        return error;
      }
      const userId = String(params.userId);
      if (
        !accounts.some((a) => !a.deleted && a.profile.id === userId) &&
        !state.rows.some((row) => row.author.id === userId)
      ) {
        return fail(404, 'Пользователь не найден.');
      }
      if (
        !body ||
        typeof body !== 'object' ||
        !('reason' in body) ||
        !validReason(body.reason)
      ) {
        return fail(422, 'Проверьте причину запрета.');
      }
      if (!('expiresAt' in body)) {
        return fail(422, 'Укажите срок запрета.');
      }
      const { reason, expiresAt } = body;
      if (
        expiresAt !== null &&
        (typeof expiresAt !== 'string' ||
          !(Date.parse(expiresAt) > Date.now()) ||
          Date.parse(expiresAt) > Date.now() + 3650 * 86400000)
      ) {
        return fail(422, 'Укажите дату в будущем.');
      }
      const ban = {
        userId,
        restrictedAt: new Date().toISOString(),
        reason,
        expiresAt,
      };
      const bans = [
        ban,
        ...state.bans.filter((item) => item.userId !== userId),
      ];
      if (!(await commit({ ...state, bans }))) {
        return conflict();
      }
      return ok(ban);
    }),
    http.delete(user, async ({ params, request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      if (
        !state.bans.some(
          (item) => item.userId === params.userId && active(item),
        )
      ) {
        return fail(404, 'Запрет уже не действует.');
      }
      const bans = state.bans.filter((item) => item.userId !== params.userId);
      if (!(await commit({ ...state, bans }))) {
        return conflict();
      }
      return empty();
    }),
  ];
}
