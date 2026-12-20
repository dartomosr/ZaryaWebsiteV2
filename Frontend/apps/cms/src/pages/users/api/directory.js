import { AuthError, roleNames } from '@zarya/auth';
import { apiBaseUrl, auth } from '../../../shared/api.js';
/** @typedef {{id:string,username:string,displayName:string,email:string,emailVerified:boolean,role:string,twoFactorEnabled:boolean,commentingRestriction:'none'|'temporary'|'permanent',commentingBanEndsAt?:string|null}} Entry */
/** @typedef {{items:Entry[],page:number,pageSize:number,nextPage:number|null}} Directory */

const users = 'admin/users';
/** @param {string} id */
function path(id) {
  return users + '/' + encodeURIComponent(id);
}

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
/** @param {string} id @param {AbortSignal} signal */
export async function getUser(id, signal) {
  return entry(await read(path(id), signal), id);
}
/** @param {string} id @param {string} role */
export async function changeRole(id, role) {
  return entry(await auth.send(path(id) + '/role', 200, { role }, 'PUT'), id);
}
/** @param {string} id @param {boolean} factor @param {import('@zarya/auth').Proof} [proof] */
export function recover(id, factor, proof) {
  return auth.send(
    path(id) + (factor ? '/2fa-recovery' : '/password-recovery'),
    202,
    { userEmailOwnershipVerified: true, proof },
  );
}
/** @param {string} targetUserId @param {string} password @param {string} totpCode */
export function transfer(targetUserId, password, totpCode) {
  return auth.send('owner/transfer', 204, { targetUserId, password, totpCode });
}
