// Модуль discussion-state.js — операции раздела mocks.
import { initialComments } from './discussion-fixtures.js';
import { updateSamples } from './updates.js';

/** @typedef {{id:string,materialType:'news'|'update',materialId:string,rootId:string|null,replyToCommentId:string|null,author:{id:string|null,displayName:string,avatarUrl:string|null,deleted:boolean},createdAt:string,editedAt:string|null,text:string|null,isPlaceholder:boolean,repliesCount:number}} Row */
/** @typedef {{userId:string,restrictedAt:string,expiresAt:string|null,reason:string|null}} Ban */
/** @typedef {{rows:Row[],hidden:Record<string,{hiddenAt:string,hiddenReason:string|null}>,bans:Ban[]}} DiscussionState */

// initialState — создаёт начальное состояние.
// Вход: нет параметров.
// Результат: объект с полями rows, hidden, bans.
/** @returns {DiscussionState} */
export function initialState() {
  const restrictedAt = new Date().toISOString();
  return {
    rows: initialComments(updateSamples('http://127.0.0.1:5173/api/')),
    hidden: {},
    bans: [
      {
        userId: 'mock-temporary',
        restrictedAt,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        reason: null,
      },
      { userId: 'mock-permanent', restrictedAt, expiresAt: null, reason: null },
    ],
  };
}
export let state = initialState();

// active — определяет активную запись.
// Вход: ban — Ban.
// Результат: результат операции active.
/** @param {Ban} ban */
export function active(ban) {
  return ban.expiresAt === null || Date.parse(ban.expiresAt) > Date.now();
}
// banUntil — определяет момент окончания запрета.
// Вход: id — ключ искомого объекта.
// Результат: результат операции banUntil.
/** @param {string} id */
export function banUntil(id) {
  const ban = state.bans.find((item) => item.userId === id && active(item));
  if (!ban) {
    return 0;
  }
  return ban.expiresAt === null ? Infinity : Date.parse(ban.expiresAt);
}

/** @type {((value:DiscussionState)=>Promise<boolean>)|undefined} */
let publish;
// replaceState — заменяет состояние.
// Вход: value — проверяемое значение.
// Результат: без возвращаемого значения.
/** @param {DiscussionState} value */
export function replaceState(value) {
  state = value;
}
// connect — устанавливает соединение с источником данных.
// Вход: send — Send.
// Результат: без возвращаемого значения.
/** @param {(value:DiscussionState)=>Promise<boolean>} send */
export function connect(send) {
  publish = send;
}
// commit — фиксирует текущие изменения.
// Вход: value — проверяемое значение.
// Результат: Promise — результат операции commit.
/** @param {DiscussionState} value */
export async function commit(value) {
  if (publish) {
    return publish(value);
  }
  replaceState(value);
  return true;
}

// status — определяет состояние операции.
// Вход: row — строка выборки.
// Результат: результат операции status.
/** @param {Row} row */
export function status(row) {
  if (row.isPlaceholder) {
    return 'author_removed';
  }
  return Object.hasOwn(state.hidden, row.id) ? 'hidden' : 'visible';
}

// visibleReplies — отбирает доступные для просмотра ответы.
// Вход: rootId — ключ для поиска root.
// Результат: результат операции visibleReplies.
/** @param {string} rootId */
export function visibleReplies(rootId) {
  return state.rows.filter(
    (item) => item.rootId === rootId && status(item) === 'visible',
  );
}
