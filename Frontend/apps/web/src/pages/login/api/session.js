import { apiBaseUrl } from '../../../shared/config/index.js';

/**
 * @typedef {{
 *   state: 'anonymous' | 'active' | 'email_verification_required' | 'two_factor_required' | 'two_factor_setup_required',
 *   user: { displayName: string } | null,
 * }} Session
 */

/**
 * @param {string} operation
 * @param {RequestInit} [options]
 */
async function authRequest(operation, options) {
  const response = await fetch(
    new URL('auth/' + operation, apiBaseUrl()),
    options,
  );
  if (!response.ok) {
    throw new Error('Сервис входа недоступен.');
  }
  return response;
}

/** @param {AbortSignal} signal */
export async function getSession(signal) {
  const response = await authRequest('session', { signal });
  return /** @type {Session} */ (await response.json());
}

export async function startLogin() {
  const response = await protectedRequest('login');
  const { authorizationUrl } = await response.json();
  const url = new URL(authorizationUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Некорректный адрес входа.');
  }
  window.location.assign(url.href);
}

export async function logout() {
  await protectedRequest('logout');
}

/** @param {string} operation */
async function protectedRequest(operation) {
  const response = await authRequest('csrf');
  const { token } = await response.json();
  return authRequest(operation, {
    method: 'POST',
    headers: { 'X-CSRF-Token': token },
  });
}
