import { apiBaseUrl } from '../../../shared/config/index.js';
import {
  getCsrfToken,
  isProfile,
  isSession,
  ProfileAccessError,
} from './session.js';

/** @param {Response} response */
async function failure(response) {
  if (response.status === 401) {
    return new ProfileAccessError('Сессия истекла. Войдите снова.');
  }
  if (response.status === 404 || response.status === 405) {
    return new Error('Эта функция пока недоступна на сервере.');
  }
  const error = await response.json().catch(() => null);
  if (typeof error?.message === 'string' && error.message.trim()) {
    return new Error(error.message);
  }
  return new Error('Не удалось выполнить действие. Повторите попытку.');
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

/** @param {unknown} result @param {string} id */
function checkProfile(result, id) {
  if (!isProfile(result) || result.id !== id) {
    throw new ProfileAccessError('Не удалось подтвердить профиль.');
  }
  return result;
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

/** @typedef {{method:'totp'|'recovery_code',code:string}} Proof */
export const accountApi = {
  /** @param {{username:string,displayName:string,email:string,password:string}} data */
  async register(data) {
    const result = record(await send('auth/register', 201, data));
    if (result.status !== 'registered') {
      throw new Error('Регистрация не подтверждена сервером.');
    }
  },
  /** @param {string} token */
  verify: (token) => send('auth/email/verify', 204, { token }),
  resend: () => send('auth/email/resend', 202),
  /** @param {string} token @param {string} newPassword */
  resetPassword: (token, newPassword) =>
    send('auth/password-recovery/complete', 204, { token, newPassword }),
  /** @param {string} token */
  async recoverFactor(token) {
    const { status } = record(
      await send('auth/2fa/assisted-recovery/complete', 200, { token }),
    );
    if (
      status !== 'two_factor_setup_required' &&
      status !== 'two_factor_disabled'
    ) {
      throw new Error('Восстановление не подтверждено сервером.');
    }
    return status;
  },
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
    const result = record(await send('auth/2fa/setup/confirm', 200, { code }));
    if (result.status !== 'enabled') {
      throw new Error('Не удалось подтвердить настройку.');
    }
    return readCodes(result);
  },
  /** @param {string} password @param {Proof} proof */
  disable: (password, proof) =>
    send('auth/2fa/disable', 204, { password, proof }),
  /** @param {string} password @param {Proof} proof */
  async rotate(password, proof) {
    return readCodes(
      await send('auth/2fa/recovery-codes/rotate', 200, { password, proof }),
    );
  },
  /** @param {string} id @param {string} displayName */
  async rename(id, displayName) {
    return checkProfile(await send('me', 200, { displayName }, 'PATCH'), id);
  },
  /** @param {string} id @param {File|null} file */
  async avatar(id, file) {
    if (!file) {
      return checkProfile(
        await send('me/avatar', 200, undefined, 'DELETE'),
        id,
      );
    }
    const data = new FormData();
    data.set('file', file);
    return checkProfile(await send('me/avatar', 200, data, 'PUT'), id);
  },
  /** @param {string} currentPassword @param {string} newPassword @param {Proof} [proof] */
  password: (currentPassword, newPassword, proof) =>
    send('me/password', 204, { currentPassword, newPassword, proof }),
  /** @param {string} password @param {string} comments @param {Proof} [proof] */
  remove: (password, comments, proof) =>
    send('me/delete', 204, { password, comments, proof }),
};
