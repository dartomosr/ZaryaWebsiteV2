// Модуль discussion.js — операции раздела model.
import { apiBaseUrl } from '../../../shared/config/index.js';
import { getCsrfToken } from '../../../entities/session/index.js';

/**
 * @typedef {{
 *   id: string,
 *   author: { id: string | null, displayName: string, avatarUrl: string | null },
 *   text: string | null,
 *   createdAt: string,
 *   editedAt: string | null,
 *   isPlaceholder: boolean,
 *   repliesCount: number,
 *   rootId: string | null,
 *   replyToCommentId: string | null
 * }} Message
 */

/**
 * @typedef {{
 *   path: string,
 *   method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
 *   body?: object
 * }} Change
 */

// Класс Unavailable — возвращает ответ о недоступности требуемой службы.
export class Unavailable extends Error {}
// Класс SessionExpired — представление данных сеанс Expired.
export class SessionExpired extends Error {}

// request — запрашивает ресурс по указанному пути.
// Вход: path — путь к ресурсу; options — настройки обработки.
// Результат: Promise — результат операции request.
/** @param {string} path @param {RequestInit} options */
async function request(path, options) {
  const response = await fetch(new URL(path, apiBaseUrl()), {
    credentials: 'include',
    cache: 'no-store',
    ...options,
  });
  if (response.status === 401) {
    throw new SessionExpired('Сессия истекла. Войдите снова.');
  }
  if (response.status === 404 && !options.method) {
    throw new Unavailable();
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    /** @type {Record<string, string>} */
    const messages = {
      database_operation_failed:
        'Не удалось сохранить комментарий. Попробуйте позже.',
      commenting_disabled: 'Комментарии к этой публикации отключены.',
      comment_banned: 'Вам временно запрещено оставлять комментарии.',
      invalid_comment_text: 'Проверьте текст комментария.',
      comment_parent_not_found:
        'Комментарий, на который вы отвечаете, уже недоступен.',
      invalid_comment_thread: 'Не удалось определить ветку комментариев.',
      material_not_found: 'Публикация больше недоступна.',
    };
    if (typeof error?.code === 'string' && messages[error.code]) {
      throw new Error(messages[error.code]);
    }
    if (response.status === 403) {
      if (
        (error?.code === 'COMMENT_BANNED' ||
          error?.code === 'COMMENTING_DISABLED') &&
        typeof error.message === 'string' &&
        error.message.trim()
      ) {
        throw new Error(error.message.trim());
      }
      throw new Error('Для этого действия нет разрешения.');
    }
    if (response.status === 429) {
      throw new Error('Слишком много запросов. Попробуйте позже.');
    }
    throw new Error('Не удалось выполнить запрос. Попробуйте ещё раз.');
  }
  return response;
}

// saveChange — сохраняет изменение.
// Вход: path — путь запроса; method; body.
// Результат: Promise — без возвращаемого значения.
/** @param {Change} change */
export async function saveChange({ path, method, body }) {
  const headers = new Headers({ 'X-CSRF-Token': await getCsrfToken() });
  if (body) {
    headers.set('Content-Type', 'application/json');
  }
  await request(path, { method, headers, body: JSON.stringify(body) });
}

// read — читает значение из источника.
// Вход: path — путь к ресурсу; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции read.
/** @param {string} path @param {AbortSignal} signal */
async function read(path, signal) {
  const response = await request(path, { signal });
  return response.json();
}

// reactions — собирает реакции на новость.
// Вход: path — путь к ресурсу; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции reactions.
/** @param {string} path @param {AbortSignal} signal */
export async function reactions(path, signal) {
  const [catalog, stats] = await Promise.all([
    read('reactions/types', signal),
    read(path + '/reactions', signal),
  ]);
  if (!Array.isArray(catalog.items) || !Array.isArray(stats.counts)) {
    throw new Error();
  }
  const counts = new Map();
  for (const row of stats.counts) {
    if (
      typeof row.typeId !== 'string' ||
      !Number.isInteger(row.count) ||
      row.count < 0
    ) {
      throw new Error();
    }
    counts.set(row.typeId, Number(row.count));
  }
  /** @type {{id:unknown,label:unknown,iconKey:unknown}[]} */
  const types = catalog.items;
  return types.map(({ id, label, iconKey }) => {
    if (
      typeof id !== 'string' ||
      typeof label !== 'string' ||
      typeof iconKey !== 'string'
    ) {
      throw new Error();
    }
    return {
      id,
      label,
      iconKey,
      count: Number(counts.get(id) ?? 0),
      selected: stats.myReactionTypeId === id,
    };
  });
}

// messages — подготавливает сообщения интерфейса.
// Вход: path — путь к ресурсу; page — номер страницы от единицы; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции messages.
/** @param {string} path @param {number} page @param {AbortSignal} signal
 * @returns {Promise<{items:Message[],nextPage:number|null}>} */
export async function messages(path, page, signal) {
  const data = await read(path + '?page=' + page + '&pageSize=10', signal);
  if (
    !Array.isArray(data.items) ||
    data.page !== page ||
    !(
      data.nextPage === null ||
      (Number.isInteger(data.nextPage) && data.nextPage > page)
    )
  ) {
    throw new Error();
  }
  for (const item of data.items) {
    if (
      typeof item.id !== 'string' ||
      typeof item.author?.displayName !== 'string' ||
      (item.author.avatarUrl != null &&
        typeof item.author.avatarUrl !== 'string')
    ) {
      throw new Error();
    }

    if (
      typeof item.isPlaceholder !== 'boolean' ||
      (!item.isPlaceholder && typeof item.text !== 'string')
    ) {
      throw new Error();
    }

    if (
      !Number.isInteger(item.repliesCount) ||
      !Number.isFinite(Date.parse(item.createdAt))
    ) {
      throw new Error();
    }
  }
  return data;
}
