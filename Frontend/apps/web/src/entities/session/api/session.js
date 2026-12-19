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

export class ProfileAccessError extends Error {}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is UserProfile} */
export function isProfile(value) {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.username === 'string' &&
    typeof value.displayName === 'string' &&
    typeof value.email === 'string' &&
    typeof value.emailVerified === 'boolean' &&
    typeof value.role === 'string' &&
    typeof value.twoFactorEnabled === 'boolean' &&
    (value.avatarUrl === null || typeof value.avatarUrl === 'string') &&
    (value.pendingEmail == null || typeof value.pendingEmail === 'string') &&
    (value.createdAt === undefined || typeof value.createdAt === 'string')
  );
}

/** @param {unknown} value @returns {value is Session} */
export function isSession(value) {
  if (!isRecord(value) || !isRecord(value.capabilities)) {
    return false;
  }
  const { capabilities, expiresAt, nextStep, state, user } = value;
  const knownStates = [
    'anonymous',
    'active',
    'email_verification_required',
    'two_factor_required',
    'two_factor_setup_required',
  ];
  return (
    typeof state === 'string' &&
    knownStates.includes(state) &&
    (state === 'anonymous' ? user === null : isProfile(user)) &&
    (expiresAt == null || typeof expiresAt === 'string') &&
    (nextStep == null || typeof nextStep === 'string') &&
    typeof capabilities.canComment === 'boolean' &&
    typeof capabilities.canReact === 'boolean' &&
    typeof capabilities.canUseCms === 'boolean' &&
    typeof capabilities.canModerate === 'boolean' &&
    typeof capabilities.canManageUsers === 'boolean'
  );
}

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
  const session = await response.json();
  if (!isSession(session)) {
    throw new Error('Некорректные данные сессии.');
  }
  return session;
}

/** @param {string} userId @param {AbortSignal} signal */
export async function getProfile(userId, signal) {
  const response = await fetch(new URL('me', apiBaseUrl()), { signal });
  if (response.status === 401 || response.status === 403) {
    throw new ProfileAccessError('Доступ к профилю недоступен.');
  }
  if (!response.ok) {
    throw new Error('Профиль недоступен.');
  }
  const profile = await response.json();
  if (!isProfile(profile)) {
    throw new Error('Некорректные данные профиля.');
  }
  if (profile.id !== userId) {
    throw new ProfileAccessError('Аккаунт в сессии изменился.');
  }
  return profile;
}

export async function startLogin() {
  const response = await protectedRequest('login');
  const { authorizationUrl } = await response.json();
  if (typeof authorizationUrl !== 'string') {
    throw new Error('Некорректный адрес входа.');
  }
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
  const token = await getCsrfToken();
  return authRequest(operation, {
    method: 'POST',
    headers: { 'X-CSRF-Token': token },
  });
}

export async function getCsrfToken() {
  const response = await authRequest('csrf');
  const { token } = await response.json();
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('Некорректный токен CSRF.');
  }
  return token;
}
