import { apiBaseUrl } from '../../../shared/config/index.js';

/**
 * @typedef {{ id: string, username: string, displayName: string,
 *   email: string, emailVerified: boolean, role: string,
 *   twoFactorEnabled: boolean, avatarUrl: string | null,
 *   pendingEmail?: string | null, createdAt?: string }} UserProfile
 * @typedef {{ canComment: boolean, canReact: boolean, canUseCms: boolean,
 *   canModerate: boolean, canManageUsers: boolean }} Capabilities
 * @typedef {{
 *   state: 'anonymous' | 'active' | 'email_verification_required' | 'two_factor_required' | 'two_factor_setup_required',
 *   user: UserProfile | null,
 *   capabilities: Capabilities,
 *   expiresAt?: string | null,
 *   nextStep?: string | null,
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

/** @param {AbortSignal} signal */
export async function getProfile(signal) {
  const response = await fetch(new URL('me', apiBaseUrl()), { signal });
  if (!response.ok) {
    throw new Error('Профиль недоступен.');
  }
  return /** @type {UserProfile} */ (await response.json());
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
