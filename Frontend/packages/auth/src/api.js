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
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.id !== 'string' || value.id.length === 0) {
    return false;
  }
  if (
    typeof value.username !== 'string' ||
    typeof value.displayName !== 'string' ||
    typeof value.email !== 'string'
  ) {
    return false;
  }
  if (
    typeof value.emailVerified !== 'boolean' ||
    typeof value.role !== 'string' ||
    typeof value.twoFactorEnabled !== 'boolean'
  ) {
    return false;
  }

  return (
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
  if (typeof state !== 'string' || !knownStates.includes(state)) {
    return false;
  }

  if (state === 'anonymous') {
    if (user !== null) {
      return false;
    }
  } else if (!isProfile(user)) {
    return false;
  }

  if (expiresAt != null && typeof expiresAt !== 'string') {
    return false;
  }
  if (nextStep != null && typeof nextStep !== 'string') {
    return false;
  }

  return (
    typeof capabilities.canComment === 'boolean' &&
    typeof capabilities.canReact === 'boolean' &&
    typeof capabilities.canUseCms === 'boolean' &&
    typeof capabilities.canModerate === 'boolean' &&
    typeof capabilities.canManageUsers === 'boolean'
  );
}

export class AuthError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
/** @typedef {{method:'totp'|'recovery_code',code:string}} Proof */
/** @param {()=>string} apiBaseUrl */
export function createAuthApi(apiBaseUrl) {
  /**
   * @param {string} operation
   * @param {RequestInit} [options]
   */
  async function authRequest(operation, options) {
    const response = await fetch(new URL('auth/' + operation, apiBaseUrl()), {
      cache: 'no-store',
      credentials: 'include',
      redirect: 'error',
      ...options,
    });
    if (!response.ok) {
      throw new AuthError(response.status, 'Сервис входа недоступен.');
    }
    return response;
  }

  /** @param {AbortSignal} signal */
  async function getSession(signal) {
    const response = await authRequest('session', { signal });
    const session = await response.json();
    if (!isSession(session)) {
      throw new Error('Некорректные данные сессии.');
    }
    return session;
  }

  async function startLogin() {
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

  async function logout() {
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

  async function getCsrfToken() {
    const response = await authRequest('csrf');
    const { token } = await response.json();
    if (typeof token !== 'string' || token.length === 0) {
      throw new Error('Некорректный токен CSRF.');
    }
    return token;
  }
  /** @param {Response} response */
  async function failure(response) {
    if (response.status === 401) {
      return new ProfileAccessError('Сессия истекла. Войдите снова.');
    }
    if (response.status === 404 || response.status === 405) {
      return new AuthError(
        response.status,
        'Эта функция пока недоступна на сервере.',
      );
    }
    const error = await response.json().catch(() => null);
    if (typeof error?.message === 'string' && error.message.trim()) {
      return new AuthError(response.status, error.message);
    }
    return new AuthError(
      response.status,
      'Не удалось выполнить действие. Повторите попытку.',
    );
  }

  /**
   * @param {string} path
   * @param {number} status
   * @param {object} [data]
   * @param {'POST'|'PUT'|'PATCH'|'DELETE'} [method]
   * @returns {Promise<unknown>}
   */
  async function send(path, status, data, method = 'POST') {
    const headers = new Headers({ 'X-CSRF-Token': await getCsrfToken() });
    let body;
    if (data instanceof FormData) {
      body = data;
    } else if (data) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(data);
    }
    const response = await fetch(new URL(path, apiBaseUrl()), {
      method,
      headers,
      body,
      cache: 'no-store',
      credentials: 'include',
      redirect: 'error',
    });
    if (response.status !== status) {
      throw await failure(response);
    }
    if (status === 204 || status === 202) {
      return;
    }
    return response.json();
  }

  /** @param {unknown} value */
  function record(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Некорректный ответ сервера.');
    }
    return /** @type {Record<string,unknown>} */ (value);
  }

  /** @param {unknown} result */
  function readCodes(result) {
    const { recoveryCodes } = record(result);
    if (
      !Array.isArray(recoveryCodes) ||
      !recoveryCodes.length ||
      !recoveryCodes.every((code) => typeof code === 'string' && code.length)
    ) {
      throw new Error(
        'Не удалось получить резервные коды. Проверьте состояние защиты перед повтором.',
      );
    }
    return /** @type {string[]} */ (recoveryCodes);
  }

  return {
    getSession,
    startLogin,
    logout,
    getCsrfToken,
    send,
    readCodes,
    /** @param {Proof} proof */
    async challenge(proof) {
      const result = await send('auth/2fa/challenge', 200, proof);
      if (!isSession(result) || result.state !== 'active') {
        throw new Error('Вход не подтверждён.');
      }
    },
    async setup() {
      const { secret, otpauthUrl } = record(await send('auth/2fa/setup', 200));
      if (
        typeof secret !== 'string' ||
        !secret ||
        typeof otpauthUrl !== 'string' ||
        !otpauthUrl.startsWith('otpauth://totp/')
      ) {
        throw new Error('Не удалось получить ключ настройки.');
      }
      return { secret, otpauthUrl };
    },
    /** @param {string} code */
    async confirm(code) {
      const result = record(
        await send('auth/2fa/setup/confirm', 200, { code }),
      );
      if (result.status !== 'enabled') {
        throw new Error('Не удалось подтвердить настройку.');
      }
      return readCodes(result);
    },
  };
}
