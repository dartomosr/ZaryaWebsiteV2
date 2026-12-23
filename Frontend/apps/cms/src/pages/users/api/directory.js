// Модуль directory.js — операции раздела api.
import { AuthError, roleNames } from '@zarya/auth';
import { apiBaseUrl, auth } from '../../../shared/api.js';
/** @typedef {{id:string,username:string,displayName:string,email:string,emailVerified:boolean,role:string,twoFactorEnabled:boolean,commentingRestriction:'none'|'temporary'|'permanent',commentingBanEndsAt?:string|null}} Entry */
/** @typedef {{items:Entry[],page:number,pageSize:number,nextPage:number|null}} Directory */

const users = 'admin/users';
// path — составляет путь к записи.
// Вход: id — ключ искомого объекта.
// Результат: результат операции path.
/** @param {string} id */
function path(id) {
  return users + '/' + encodeURIComponent(id);
}

// read — читает значение из источника.
// Вход: endpoint — Endpoint; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции read.
/** @param {string} endpoint @param {AbortSignal} signal @returns {Promise<unknown>} */
async function read(endpoint, signal) {
  const response = await fetch(new URL(endpoint, apiBaseUrl()), {
    signal,
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
  if (response.status !== 200) {
    throw new AuthError(response.status, 'Не удалось получить данные.');
  }
  return response.json();
}

// entry — формирует одну запись.
// Вход: value — проверяемое значение; id — ключ искомого объекта.
// Результат: результат операции entry.
/** @param {unknown} value @param {string} [id] @returns {Entry} */
function entry(value, id) {
  const item = /** @type {Entry} */ (value);
  const invalidDataMessage = 'Некорректная запись пользователя.';
  if (
    !item ||
    typeof item.id !== 'string' ||
    !item.id ||
    (id !== undefined && item.id !== id)
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof item.username !== 'string' ||
    typeof item.displayName !== 'string' ||
    typeof item.email !== 'string' ||
    typeof item.emailVerified !== 'boolean' ||
    typeof item.twoFactorEnabled !== 'boolean'
  ) {
    throw new Error(invalidDataMessage);
  }

  if (typeof item.role !== 'string' || !Object.hasOwn(roleNames, item.role)) {
    throw new Error(invalidDataMessage);
  }

  if (
    !['none', 'temporary', 'permanent'].includes(item.commentingRestriction) ||
    (item.commentingBanEndsAt != null &&
      !Number.isFinite(Date.parse(item.commentingBanEndsAt)))
  ) {
    throw new Error(invalidDataMessage);
  }
  return item;
}
// listUsers — выбирает список пользователей.
// Вход: page — номер страницы от единицы; signal — сигнал отмены загрузки.
// Результат: Promise — объект с полями items.
/** @param {number} page @param {AbortSignal} signal */
export async function listUsers(page, signal) {
  const result = /** @type {Directory} */ (
    await read(users + '?page=' + page + '&pageSize=12', signal)
  );
  if (
    !result ||
    result.page !== page ||
    !Number.isInteger(result.pageSize) ||
    result.pageSize < 1 ||
    result.pageSize > 50
  ) {
    throw new Error('Некорректный список пользователей.');
  }

  if (
    !Array.isArray(result.items) ||
    result.items.length > result.pageSize ||
    (result.nextPage !== null &&
      (!Number.isInteger(result.nextPage) || result.nextPage <= page))
  ) {
    throw new Error('Некорректный список пользователей.');
  }
  return { ...result, items: result.items.map((item) => entry(item)) };
}
// getUser — получает пользователя.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции getUser.
/** @param {string} id @param {AbortSignal} signal */
export async function getUser(id, signal) {
  return entry(await read(path(id), signal), id);
}
// changeRole — меняет роль выбранного пользователя.
// Вход: id — ключ искомого объекта; role — назначаемая роль.
// Результат: Promise — результат операции changeRole.
/** @param {string} id @param {string} role */
export async function changeRole(id, role) {
  return entry(await auth.send(path(id) + '/role', 200, { role }, 'PUT'), id);
}
// recover — начинает восстановление доступа.
// Вход: id — ключ искомого объекта; factor — второй фактор; proof — подтверждение второго фактора.
// Результат: результат операции recover.
/** @param {string} id @param {boolean} factor @param {import('@zarya/auth').Proof} [proof] */
export function recover(id, factor, proof) {
  return auth.send(
    path(id) + (factor ? '/2fa-recovery' : '/password-recovery'),
    202,
    { userEmailOwnershipVerified: true, proof },
  );
}
// transfer — передаёт права владельца.
// Вход: targetUserId — ключ для поиска targetUser; password — пароль для проверки; totpCode — Totp Code.
// Результат: результат операции transfer.
/** @param {string} targetUserId @param {string} password @param {string} totpCode */
export function transfer(targetUserId, password, totpCode) {
  return auth.send('owner/transfer', 204, { targetUserId, password, totpCode });
}
