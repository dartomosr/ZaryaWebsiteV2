// Модуль account-handlers.js — операции раздела mocks.
import { http, HttpResponse } from 'msw/http';
import {
  accounts,
  csrf,
  currentAccount,
  endMockLogin,
  passChallenge,
  register,
  snapshot,
} from './login-session.js';

/** @typedef {import('./login-session.js').Account} Account */
/** @typedef {Record<string,unknown>} Data */
const headers = { 'Cache-Control': 'no-store' };
// fail — формирует ответ с ошибкой.
// Вход: status — состояние или код ответа; message — пояснение для получателя.
// Результат: результат операции fail.
/** @param {number} status @param {string} message */
export function fail(status, message) {
  return HttpResponse.json(
    { code: 'REQUEST_FAILED', message },
    { status, headers },
  );
}
// empty — проверяет отсутствие содержимого.
// Вход: status — состояние или код ответа.
// Результат: результат операции empty.
/** @param {number} [status] */
export function empty(status = 204) {
  return new HttpResponse(null, { status, headers });
}
// ok — формирует успешный ответ.
// Вход: data — данные для обработки.
// Результат: результат операции ok.
/** @param {object} data */
export function ok(data) {
  return HttpResponse.json(data, { headers });
}
// text — извлекает текстовое значение.
// Вход: value — проверяемое значение; min — Min; max — верхняя граница.
// Результат: результат операции text.
/** @param {unknown} value @param {number} [min] @param {number} [max] @returns {value is string} */
function text(value, min = 1, max = 128) {
  return (
    typeof value === 'string' &&
    value.trim().length >= min &&
    value.length <= max
  );
}
// password — проверяет переданный пароль.
// Вход: value — проверяемое значение.
// Результат: результат операции password.
/** @param {unknown} value @returns {value is string} */
function password(value) {
  return text(value, 8) && /\p{L}/u.test(value) && /[0-9]/.test(value);
}
// createAccount — создаёт учётную запись.
// Вход: username; displayName; email; password.
// Результат: результат операции createAccount.
/** @param {Data} body */
function createAccount({ username, displayName, email, password: pass }) {
  if (
    !text(username, 3, 30) ||
    !/^\w+$/.test(username) ||
    !text(displayName, 3, 30) ||
    !text(email, 1, 254) ||
    !email.includes('@') ||
    !password(pass)
  ) {
    return fail(422, 'Проверьте данные регистрации.');
  }
  if (
    accounts.some(
      ({ profile }) =>
        profile.username.toLowerCase() === username.toLowerCase() ||
        profile.email.toLowerCase() === email.toLowerCase(),
    )
  ) {
    return fail(409, 'Логин или почта уже заняты.');
  }
  register(username, email, displayName, pass);
  return HttpResponse.json({ status: 'registered' }, { status: 201, headers });
}

// Общий демонстрационный ключ только для MSW. Можно использовать и код из приложения.
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
// validOtp — проверяет корректность Otp.
// Вход: value — проверяемое значение.
// Результат: Promise — результат операции validOtp.
/** @param {unknown} value */
export async function validOtp(value) {
  if (value === '123456') {
    return true;
  }
  if (typeof value !== 'string' || !/^\d{6}$/.test(value)) {
    return false;
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('12345678901234567890'),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(Math.floor(Date.now() / 30000)));
  const digest = new DataView(await crypto.subtle.sign('HMAC', key, counter));
  const offset = digest.getUint8(19) & 15;
  return (digest.getUint32(offset) & 0x7fffffff) % 1000000 === Number(value);
}

// validProof — проверяет корректность подтверждение доступа.
// Вход: account — текущий аккаунт; proof — подтверждение второго фактора.
// Результат: Promise — результат операции validProof.
/** @param {Account} account @param {unknown} proof */
export async function validProof(account, proof) {
  if (
    !proof ||
    typeof proof !== 'object' ||
    !('method' in proof) ||
    !('code' in proof) ||
    !text(proof.code)
  ) {
    return false;
  }
  if (proof.method === 'totp') {
    return validOtp(proof.code);
  }
  return proof.method === 'recovery_code' && account.codes.delete(proof.code);
}
// replaceCodes — заменяет Codes.
// Вход: account — текущий аккаунт.
// Результат: результат операции replaceCodes.
/** @param {Account} account */
function replaceCodes(account) {
  const recoveryCodes = Array.from({ length: 6 }, () =>
    crypto.randomUUID().slice(0, 8),
  );
  account.codes = new Set(recoveryCodes);
  return recoveryCodes;
}

// changeAvatar — изменяет аватар.
// Вход: account — текущий аккаунт; data — данные для обработки.
// Результат: Promise — результат операции changeAvatar.
/** @param {Account} account @param {Data} data */
async function changeAvatar(account, data) {
  let url = null;
  if (data.file) {
    const file = data.file;
    if (
      typeof file !== 'object' ||
      !('arrayBuffer' in file) ||
      typeof file.arrayBuffer !== 'function' ||
      !('type' in file) ||
      !text(file.type) ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    ) {
      return fail(422, 'Неподдерживаемый тип файла.');
    }
    const blob = new Blob([await file.arrayBuffer()], { type: file.type });
    if (!blob.size || blob.size > 2097152) {
      return fail(422, 'Проверьте размер файла.');
    }
    if (typeof createImageBitmap === 'function') {
      try {
        const image = await createImageBitmap(blob);
        image.close();
      } catch {
        return fail(422, 'Не удалось прочитать изображение.');
      }
    }
    url = URL.createObjectURL(blob);
  }
  if (account.profile.avatarUrl) {
    URL.revokeObjectURL(account.profile.avatarUrl);
  }
  account.profile.avatarUrl = url;
  return ok(account.profile);
}

// accountHandlers — настраивает ответы имитации сервера для профиля.
// Вход: baseUrl — Base Url; deleteContributions — Delete Contributions.
// Результат: результат операции accountHandlers.
/**
 * @param {string} baseUrl
 * @param {(id:string,erase:boolean)=>void|Promise<boolean>} deleteContributions
 */
export function accountHandlers(baseUrl, deleteContributions) {
  const usedTokens = new Set();
  // url — формирует адрес ресурса.
  // Вход: path — путь к ресурсу.
  // Результат: результат операции url.
  /** @param {string} path */
  const url = (path) => new URL(path, baseUrl).href;
  // route — определяет маршрут запроса.
  // Вход: method — способ выполнения запроса; path — путь к ресурсу; handle — Handle.
  // Результат: результат операции route.
  /** @param {'post'|'patch'|'put'|'delete'} method @param {string} path @param {(data:Data)=>Response|Promise<Response>} handle */
  function route(method, path, handle) {
    return http[method](url(path), async ({ request }) => {
      if (request.headers.get('X-CSRF-Token') !== csrf) {
        return fail(403, 'Обновите страницу.');
      }
      const type = request.headers.get('Content-Type') ?? '';
      /** @type {unknown} */
      let data = {};
      if (type.includes('multipart/form-data')) {
        data = Object.fromEntries(await request.formData());
      } else if (type.includes('application/json')) {
        data = await request.json();
      }
      if (!data || typeof data !== 'object') {
        return fail(400, 'Проверьте запрос.');
      }
      return handle(/** @type {Data} */ (data));
    });
  }
  // allowed — проверяет допустимость операции.
  // Вход: handle — Handle; states — States.
  // Результат: результат операции allowed.
  /** @param {(account:Account,data:Data)=>Response|Promise<Response>} handle @param {string[]} [states] */
  function allowed(handle, states = ['active']) {
    /** @param {Data} data */
    return (data) => {
      const account = currentAccount();
      if (!account) {
        return HttpResponse.json(
          { code: 'UNAUTHORIZED', message: 'Sign in to continue.' },
          { status: 401, headers },
        );
      }
      if (!states.includes(snapshot().state)) {
        return fail(403, 'Действие недоступно.');
      }
      return handle(account, data);
    };
  }
  // byToken — находит операцию по токену.
  // Вход: kind — разновидность объекта; handle — Handle.
  // Результат: результат операции byToken.
  /** @param {string} kind @param {(account:Account,data:Data)=>Response} handle */
  function byToken(kind, handle) {
    /** @param {Data} data */
    return (data) => {
      const item = accounts.find(
        (a) => !a.deleted && data.token === kind + '-' + a.profile.username,
      );
      if (!item || usedTokens.has(data.token)) {
        return fail(410, 'Токен недействителен или уже использован.');
      }
      const response = handle(item, data);
      if (response.ok) {
        usedTokens.add(data.token);
      }
      return response;
    };
  }
  // sensitive — обрабатывает действие с дополнительным подтверждением.
  // Вход: handle — Handle.
  // Результат: результат операции sensitive.
  /** @param {(account:Account,data:Data)=>Response|Promise<Response>} handle */
  function sensitive(handle) {
    return allowed(async (account, data) => {
      if ((data.currentPassword ?? data.password) !== account.password) {
        return fail(403, 'Неверный текущий пароль.');
      }
      if (
        account.profile.twoFactorEnabled &&
        !(await validProof(account, data.proof))
      ) {
        return fail(403, 'Неверный код подтверждения.');
      }
      return handle(account, data);
    });
  }
  const setupStates = ['active', 'two_factor_setup_required'];
  return [
    http.get(url('auth/csrf'), () => ok({ token: csrf })),
    http.get(url('auth/session'), () => ok(snapshot())),
    http.get(url('me'), () => allowed((account) => ok(account.profile))({})),
    route('post', 'auth/register', createAccount),
    route(
      'post',
      'auth/email/resend',
      allowed(() => empty(202), ['email_verification_required']),
    ),
    route(
      'post',
      'auth/email/verify',
      byToken('verify', (account) => {
        account.profile.emailVerified = true;
        return empty();
      }),
    ),
    route(
      'post',
      'auth/password-recovery/complete',
      byToken('password', (account, data) => {
        if (!password(data.newPassword)) {
          return fail(422, 'Проверьте пароль.');
        }
        account.password = data.newPassword;
        if (account === currentAccount()) {
          endMockLogin();
        }
        return empty();
      }),
    ),
    route(
      'post',
      'auth/2fa/assisted-recovery/complete',
      byToken('factor', (account) => {
        if (account.profile.role === 'owner') {
          return fail(
            403,
            'Владельцу требуется особая процедура восстановления.',
          );
        }
        account.profile.twoFactorEnabled = false;
        account.codes.clear();
        if (account === currentAccount()) {
          endMockLogin();
        }
        return ok({
          status:
            account.profile.role === 'user'
              ? 'two_factor_disabled'
              : 'two_factor_setup_required',
        });
      }),
    ),
    route(
      'post',
      'auth/2fa/challenge',
      allowed(
        async (account, data) => {
          if (!(await validProof(account, data))) {
            return fail(403, 'Неверный код подтверждения.');
          }
          passChallenge();
          return ok(snapshot());
        },
        ['two_factor_required'],
      ),
    ),
    route(
      'post',
      'auth/2fa/setup',
      allowed((account) => {
        if (account.profile.twoFactorEnabled) {
          return fail(409, 'Защита уже включена.');
        }
        account.pendingUntil = Date.now() + 300000;
        return ok({
          secret,
          otpauthUrl:
            'otpauth://totp/Zarya:' +
            encodeURIComponent(account.profile.username) +
            '?secret=' +
            secret +
            '&issuer=Zarya',
        });
      }, setupStates),
    ),
    route(
      'post',
      'auth/2fa/setup/confirm',
      allowed(async (account, data) => {
        if (!(await validOtp(data.code))) {
          return fail(422, 'Неверный код приложения.');
        }
        if (account.pendingUntil <= Date.now()) {
          return fail(409, 'Начните настройку заново.');
        }
        account.pendingUntil = 0;
        account.profile.twoFactorEnabled = true;
        passChallenge();
        return ok({ status: 'enabled', recoveryCodes: replaceCodes(account) });
      }, setupStates),
    ),
    route(
      'post',
      'auth/2fa/disable',
      sensitive((account) => {
        if (
          account.profile.role !== 'user' ||
          !account.profile.twoFactorEnabled
        ) {
          return fail(403, 'Нельзя отключить защиту.');
        }
        account.profile.twoFactorEnabled = false;
        account.codes.clear();
        return empty();
      }),
    ),
    route(
      'post',
      'auth/2fa/recovery-codes/rotate',
      sensitive((account) => {
        if (!account.profile.twoFactorEnabled) {
          return fail(409, 'Сначала включите защиту.');
        }
        return ok({ recoveryCodes: replaceCodes(account) });
      }),
    ),
    route(
      'patch',
      'me',
      allowed((account, data) => {
        if (!text(data.displayName, 3, 30)) {
          return fail(422, 'Проверьте длину имени.');
        }
        account.profile.displayName = data.displayName;
        return ok(account.profile);
      }),
    ),
    route(
      'put',
      'me/avatar',
      allowed((account, data) =>
        data.file ? changeAvatar(account, data) : fail(422, 'Выберите файл.'),
      ),
    ),
    route(
      'delete',
      'me/avatar',
      allowed((account) => changeAvatar(account, {})),
    ),
    route(
      'post',
      'me/password',
      sensitive((account, data) => {
        if (!password(data.newPassword)) {
          return fail(422, 'Проверьте новый пароль.');
        }
        account.password = data.newPassword;
        return empty();
      }),
    ),
    route(
      'post',
      'me/delete',
      sensitive(async (account, data) => {
        if (account.profile.role === 'owner') {
          return fail(409, 'Передайте владение.');
        }
        if (
          !['keep_anonymized', 'erase_text'].includes(String(data.comments))
        ) {
          return fail(400, 'Выберите действие.');
        }
        if (
          (await deleteContributions(
            account.profile.id,
            data.comments === 'erase_text',
          )) === false
        ) {
          return fail(409, 'Обсуждение изменилось. Повторите попытку.');
        }
        if (account.profile.avatarUrl) {
          URL.revokeObjectURL(account.profile.avatarUrl);
        }
        account.deleted = true;
        endMockLogin();
        return empty();
      }),
    ),
  ];
}
