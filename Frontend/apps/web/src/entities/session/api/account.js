// Модуль account.js — операции раздела api.
import { isProfile, ProfileAccessError } from '@zarya/auth';
import { auth } from './session.js';
const { send } = auth;
// record — проверяет структуру полученного объекта.
// Вход: value — проверяемое значение.
// Результат: результат операции record.
/** @typedef {import('@zarya/auth').Proof} Proof */
/** @param {unknown} value */
function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Некорректный ответ сервера.');
  }
  return /** @type {Record<string,unknown>} */ (value);
}

// checkProfile — проверяет профиль.
// Вход: result — результат предыдущего шага; id — ключ искомого объекта.
// Результат: результат операции checkProfile.
/** @param {unknown} result @param {string} id */
function checkProfile(result, id) {
  if (!isProfile(result) || result.id !== id) {
    throw new ProfileAccessError('Не удалось подтвердить профиль.');
  }
  return result;
}

export const accountApi = {
  // register — регистрирует пользователя.
  // Вход: data — данные для обработки.
  // Результат: Promise — без возвращаемого значения.
  /** @param {{username:string,displayName:string,email:string,password:string}} data */
  async register(data) {
    const result = record(await send('auth/register', 201, data));
    if (result.status !== 'registered') {
      throw new Error('Регистрация не подтверждена сервером.');
    }
  },
  // verify — подтверждает переданные данные.
  // Вход: token — маркер подтверждения.
  // Результат: результат операции verify.
  /** @param {string} token */
  verify: (token) => {
    return send('auth/email/verify', 204, { token });
  },
  // resend — повторяет отправку подтверждения.
  // Вход: нет параметров.
  // Результат: результат операции resend.
  resend: () => {
    return send('auth/email/resend', 202);
  },
  // resetPassword — сбрасывает пароль.
  // Вход: token — маркер подтверждения; newPassword — New пароль.
  // Результат: результат операции resetPassword.
  /** @param {string} token @param {string} newPassword */
  resetPassword: (token, newPassword) => {
    return send('auth/password-recovery/complete', 204, { token, newPassword });
  },
  // recoverFactor — восстанавливает доступ ко второму фактору.
  // Вход: token — маркер подтверждения.
  // Результат: Promise — результат операции recoverFactor.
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
  challenge: auth.challenge,
  setup: auth.setup,
  confirm: auth.confirm,
  // disable — отключает второй фактор учётной записи.
  // Вход: password — пароль для проверки; proof — подтверждение второго фактора.
  // Результат: результат операции disable.
  /** @param {string} password @param {Proof} proof */
  disable: (password, proof) => {
    return send('auth/2fa/disable', 204, { password, proof });
  },
  // rotate — обновляет набор кодов.
  // Вход: password — пароль для проверки; proof — подтверждение второго фактора.
  // Результат: Promise — результат операции rotate.
  /** @param {string} password @param {Proof} proof */
  async rotate(password, proof) {
    return auth.readCodes(
      await send('auth/2fa/recovery-codes/rotate', 200, { password, proof }),
    );
  },
  // rename — обновляет отображаемое имя.
  // Вход: id — ключ искомого объекта; displayName — имя для отображения.
  // Результат: Promise — результат операции rename.
  /** @param {string} id @param {string} displayName */
  async rename(id, displayName) {
    return checkProfile(await send('me', 200, { displayName }, 'PATCH'), id);
  },
  // avatar — обновляет изображение профиля.
  // Вход: id — ключ искомого объекта; file — выбранный файл.
  // Результат: Promise — результат операции avatar.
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
  // password — проверяет переданный пароль.
  // Вход: currentPassword — Current пароль; newPassword — New пароль; proof — подтверждение второго фактора.
  // Результат: результат операции password.
  /** @param {string} currentPassword @param {string} newPassword @param {Proof} [proof] */
  password: (currentPassword, newPassword, proof) => {
    return send('me/password', 204, { currentPassword, newPassword, proof });
  },
  // remove — удаляет выбранный объект.
  // Вход: password — пароль для проверки; comments — комментарии; proof — подтверждение второго фактора.
  // Результат: результат операции remove.
  /** @param {string} password @param {string} comments @param {Proof} [proof] */
  remove: (password, comments, proof) => {
    return send('me/delete', 204, { password, comments, proof });
  },
};
