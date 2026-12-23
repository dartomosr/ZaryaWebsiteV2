// Модуль moderation.js — операции раздела api.
import { AuthError } from '@zarya/auth';
import { apiBaseUrl, auth } from '../../../shared/api.js';

/** @typedef {{id:string,author:{id:string|null,displayName:string,deleted:boolean},materialType:'news'|'update',materialId:string,rootId:string|null,replyToCommentId:string|null,text:string|null,createdAt:string,editedAt:string|null,repliesCount:number,isPlaceholder:boolean}} Comment */
/** @typedef {{comment:Comment,moderationStatus:'visible'|'hidden'|'author_removed',hiddenAt:string|null,hiddenReason:string|null}} Entry */
/** @typedef {{userId:string,restrictedAt:string,expiresAt:string|null,reason:string|null}} Ban */
/** @typedef {{page:number,nextPage:number|null,comments:Entry[],bans:Ban[]}} Page */
/** @typedef {{kind:'hide',item:Entry}|{kind:'restore',item:Entry}|{kind:'ban',userId:string,name?:string}|{kind:'remove',item:Ban}} Action */

const base = 'moderation/';
// date — форматирует дату.
// Вход: value — проверяемое значение.
// Результат: результат операции date.
/** @param {unknown} value */
function date(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
// optional — обрабатывает необязательное значение.
// Вход: value — проверяемое значение.
// Результат: результат операции optional.
/** @param {unknown} value */
function optional(value) {
  return value === null || typeof value === 'string';
}
// entry — формирует одну запись.
// Вход: value — проверяемое значение.
// Результат: результат операции entry.
/** @param {unknown} value @returns {Entry} */
function entry(value) {
  const item = /** @type {Entry} */ (value);
  const row = item?.comment;
  const invalidDataMessage = 'Некорректный комментарий.';
  if (
    !row ||
    !['visible', 'hidden', 'author_removed'].includes(item.moderationStatus) ||
    !optional(item.hiddenReason) ||
    (item.hiddenAt !== null && !date(item.hiddenAt))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof row.id !== 'string' ||
    !row.id ||
    !['news', 'update'].includes(row.materialType) ||
    typeof row.materialId !== 'string' ||
    !row.materialId
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    !date(row.createdAt) ||
    !optional(row.rootId) ||
    !optional(row.replyToCommentId)
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof row.author?.displayName !== 'string' ||
    !optional(row.author.id) ||
    typeof row.author.deleted !== 'boolean'
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof row.isPlaceholder !== 'boolean' ||
    !Number.isInteger(row.repliesCount) ||
    row.repliesCount < 0 ||
    !optional(row.text)
  ) {
    throw new Error(invalidDataMessage);
  }
  if (item.moderationStatus === 'author_removed') {
    return {
      ...item,
      comment: { ...row, text: null, isPlaceholder: true },
      hiddenReason: null,
      hiddenAt: null,
    };
  }
  return item;
}
// ban — ограничивает комментирование.
// Вход: value — проверяемое значение.
// Результат: результат операции ban.
/** @param {unknown} value @returns {Ban} */
function ban(value) {
  const row = /** @type {Ban} */ (value);
  if (
    !row ||
    typeof row.userId !== 'string' ||
    !row.userId ||
    !date(row.restrictedAt) ||
    (row.expiresAt !== null && !date(row.expiresAt)) ||
    !optional(row.reason)
  ) {
    throw new Error('Некорректный запрет.');
  }
  return row;
}
// read — читает значение из источника.
// Вход: path — путь к ресурсу; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции read.
/** @param {string} path @param {AbortSignal} signal */
async function read(path, signal) {
  const response = await fetch(new URL(path, apiBaseUrl()), {
    signal,
    cache: 'no-store',
    credentials: 'include',
    redirect: 'error',
  });
  if (response.status !== 200) {
    throw new AuthError(response.status, 'Не удалось получить данные.');
  }
  return response.json();
}
// list — загружает список с заданными ограничениями.
// Вход: section — Section; page — номер страницы от единицы; status — состояние или код ответа; signal — сигнал отмены загрузки.
// Результат: Promise — объект с полями page, nextPage, comments, bans.
/** @param {'comments'|'bans'} section @param {number} page @param {string} status @param {AbortSignal} signal @returns {Promise<Page>} */
export async function list(section, page, status, signal) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: section === 'comments' ? '7' : '12',
  });
  if (section === 'comments') {
    params.set('status', status);
  }
  const path = section === 'comments' ? 'comments' : 'comment-bans';
  const result = await read(base + path + '?' + params, signal);
  if (
    result?.page !== page ||
    !Array.isArray(result.items) ||
    !Number.isInteger(result.pageSize) ||
    result.pageSize < 1 ||
    result.pageSize > 50
  ) {
    throw new Error('Некорректная страница.');
  }

  if (
    result.items.length > result.pageSize ||
    (result.nextPage !== null &&
      (!Number.isInteger(result.nextPage) || result.nextPage <= page))
  ) {
    throw new Error('Некорректная страница.');
  }
  const items = /** @type {unknown[]} */ (result.items);
  return {
    page,
    nextPage: result.nextPage,
    comments: section === 'comments' ? items.map(entry) : [],
    bans: section === 'bans' ? items.map(ban) : [],
  };
}
// materialPath — строит путь к материалу.
// Вход: row — строка выборки.
// Результат: результат операции materialPath.
/** @param {Comment} row */
export function materialPath(row) {
  return (
    (row.materialType === 'news' ? 'news/' : 'updates/') +
    encodeURIComponent(row.materialId)
  );
}
// publicationTitle — извлекает заголовок материала.
// Вход: path — путь к ресурсу; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции publicationTitle.
/** @param {string} path @param {AbortSignal} signal */
export async function publicationTitle(path, signal) {
  const item = await read(path, signal);
  if (typeof item?.title !== 'string') {
    throw new Error();
  }
  return item.title;
}

// apply — применяет подтверждённые изменения.
// Вход: action — выбранное действие; reason — обоснование действия; expiresAt — момент окончания ограничения.
// Результат: Promise — без возвращаемого значения.
/** @param {Action} action @param {string|null} reason @param {string|null} expiresAt */
export async function apply(action, reason, expiresAt) {
  if (action.kind === 'hide' || action.kind === 'restore') {
    const id = action.item.comment.id;
    const path =
      base + 'comments/' + encodeURIComponent(id) + '/' + action.kind;
    const body = action.kind === 'hide' ? { reason } : undefined;
    await auth.send(path, 204, body);
    return;
  }
  const userId = action.kind === 'ban' ? action.userId : action.item.userId;
  const path = base + 'users/' + encodeURIComponent(userId) + '/comment-ban';
  if (action.kind === 'remove') {
    await auth.send(path, 204, undefined, 'DELETE');
    return;
  }
  const updated = ban(await auth.send(path, 200, { expiresAt, reason }, 'PUT'));
  if (updated.userId !== userId) {
    throw new Error();
  }
}

// contextPage — определяет страницу для восстановления позиции.
// Вход: row — строка выборки; page — номер страницы от единицы; signal — сигнал отмены загрузки.
// Результат: Promise — объект с полями comments, next.
/** @param {Comment} row @param {number} page @param {AbortSignal} signal */
export async function contextPage(row, page, signal) {
  const root = row.rootId ?? row.id;
  let path;
  if (row.rootId) {
    path = materialPath(row) + '/comments';
  } else {
    path = 'comments/' + encodeURIComponent(root) + '/replies';
  }
  const result = await read(path + '?page=' + page + '&pageSize=50', signal);
  if (
    result?.page !== page ||
    !Array.isArray(result.items) ||
    (result.nextPage !== null &&
      (!Number.isInteger(result.nextPage) || result.nextPage <= page))
  ) {
    throw new Error();
  }
  const rows = /** @type {Comment[]} */ (result.items);
  const matches = rows.filter((item) => {
    return (
      item?.materialId === row.materialId &&
      item.materialType === row.materialType &&
      (row.rootId ? item.id === root : item.rootId === root)
    );
  });
  const comments = matches.filter((item) => {
    return (
      item.isPlaceholder === false &&
      typeof item.author?.displayName === 'string' &&
      typeof item.text === 'string'
    );
  });
  const next = /** @type {number|null} */ (result.nextPage);
  return { comments, next: row.rootId && matches.length ? null : next };
}
