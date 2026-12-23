// Модуль api.js — операции раздела src.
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

// Класс ProfileAccessError — представление данных профиль права доступа описание ошибки.
export class ProfileAccessError extends Error {}

// isRecord — проверяет условие запись для клиента.
// Вход: value — проверяемое значение.
// Результат: результат операции isRecord.
/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// isProfile — проверяет условие профиль.
// Вход: value — проверяемое значение.
// Результат: результат операции isProfile.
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

// isSession — проверяет условие сеанс.
// Вход: value — проверяемое значение.
// Результат: результат операции isSession.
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

// Класс AuthError — представление данных Auth описание ошибки.
export class AuthError extends Error {
  // constructor — инициализирует объект и его зависимости.
  // Вход: status — состояние или код ответа; message — пояснение для получателя.
  // Результат: без возвращаемого значения.
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
// createAuthApi — создаёт Auth интерфейс API.
// Вход: apiBaseUrl — интерфейс API Base Url.
// Результат: объект с полями getSession, startLogin, logout, getCsrfToken, send, readCodes, challenge, setup, confirm.
/** @typedef {{method:'totp'|'recovery_code',code:string}} Proof */
/** @param {()=>string} apiBaseUrl */
export function createAuthApi(apiBaseUrl) {
  // authRequest — выполняет запрос аутентификации.
  // Вход: operation — Operation; options — настройки обработки.
  // Результат: Promise — результат операции authRequest.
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

  // getSession — возвращает состояние текущего сеанса.
  // Вход: signal — сигнал отмены загрузки.
  // Результат: Promise — результат операции getSession.
  /** @param {AbortSignal} signal */
  async function getSession(signal) {
    const response = await authRequest('session', { signal });
    const session = await response.json();
    if (!isSession(session)) {
      throw new Error('Некорректные данные сессии.');
    }
    return session;
  }

  // startLogin — запускает форму входа.
  // Вход: нет параметров.
  // Результат: Promise — без возвращаемого значения.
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

  // logout — завершает активный сеанс.
  // Вход: нет параметров.
  // Результат: Promise — без возвращаемого значения.
  async function logout() {
    await protectedRequest('logout');
  }

  // protectedRequest — выполняет запрос с проверкой прав.
  // Вход: operation — Operation.
  // Результат: Promise — результат операции protectedRequest.
  /** @param {string} operation */
  async function protectedRequest(operation) {
    const token = await getCsrfToken();
    return authRequest(operation, {
      method: 'POST',
      headers: { 'X-CSRF-Token': token },
    });
  }

  // getCsrfToken — получает Csrf токен подтверждения.
  // Вход: нет параметров.
  // Результат: Promise — результат операции getCsrfToken.
  async function getCsrfToken() {
    const response = await authRequest('csrf');
    const { token } = await response.json();
    if (typeof token !== 'string' || token.length === 0) {
      throw new Error('Некорректный токен CSRF.');
    }
    return token;
  }
  // failure — преобразует ошибочный ответ в сообщение для клиента.
  // Вход: response — полученный ответ.
  // Результат: Promise — результат операции failure.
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
    if (error?.code === 'password_policy_failed') {
      return new AuthError(
        response.status,
        'Пароль должен содержать 8–128 символов, букву и цифру.',
      );
    }
    if (typeof error?.message === 'string' && error.message.trim()) {
      return new AuthError(response.status, error.message);
    }
    return new AuthError(
      response.status,
      'Не удалось выполнить действие. Повторите попытку.',
    );
  }

  // send — отправляет данные и проверяет ответ.
  // Вход: path — путь к ресурсу; status — состояние или код ответа; data — данные для обработки; method — способ выполнения запроса.
  // Результат: Promise — результат операции send.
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

  // record — проверяет структуру полученного объекта.
  // Вход: value — проверяемое значение.
  // Результат: результат операции record.
  /** @param {unknown} value */
  function record(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Некорректный ответ сервера.');
    }
    return /** @type {Record<string,unknown>} */ (value);
  }

  // readCodes — считывает Codes.
  // Вход: result — результат предыдущего шага.
  // Результат: результат операции readCodes.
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
    // challenge — начинает проверку личности.
    // Вход: proof — подтверждение второго фактора.
    // Результат: Promise — без возвращаемого значения.
    /** @param {Proof} proof */
    async challenge(proof) {
      const result = await send('auth/2fa/challenge', 200, proof);
      if (!isSession(result) || result.state !== 'active') {
        throw new Error('Вход не подтверждён.');
      }
    },
    // setup — подготавливает окружение.
    // Вход: нет параметров.
    // Результат: Promise — объект с полями secret, otpauthUrl.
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
    // confirm — проверяет ввод и подтверждает выбранное действие.
    // Вход: code — код операции или подтверждения.
    // Результат: Promise — результат операции confirm.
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
