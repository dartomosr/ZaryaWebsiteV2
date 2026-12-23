// Модуль login-session.js — операции раздела mocks.
import { banUntil } from './discussion-state.js';
/** @typedef {import('@zarya/auth').UserProfile} Profile */
const storageKey = 'zarya-mock-login-session';
const selectedKey = 'zarya-mock-account';
const factorKey = 'zarya-mock-factor';
export const csrf = 'mock-account-csrf';

// sample — подготавливает пример данных.
// Вход: username — логин пользователя; label — Label; role — назначаемая роль.
// Результат: объект с полями profile, label, password, codes, pendingUntil, banUntil, deleted.
/** @param {string} username @param {string} label @param {string} [role] */
function sample(username, label, role = 'user') {
  const first = username === 'zarya_test';
  /** @type {Profile} */
  const profile = {
    id: first ? 'mock-user-001' : 'mock-' + username,
    username,
    displayName: first ? 'Тестовый пользователь' : label,
    email: first ? 'zarya@example.test' : username + '@example.test',
    emailVerified: username !== 'unverified',
    role,
    twoFactorEnabled: username === 'protected_user' || role !== 'user',
    avatarUrl: null,
    pendingEmail: null,
    createdAt: '2026-01-15T12:00:00Z',
  };
  return {
    profile,
    label,
    password: 'Zarya123',
    codes: new Set(['reserve-' + username]),
    pendingUntil: 0,
    // banUntil — определяет момент окончания запрета.
    // Вход: нет параметров.
    // Результат: результат операции banUntil.
    get banUntil() {
      return banUntil(profile.id);
    },
    deleted: false,
  };
}

export const accounts = [
  sample('zarya_test', 'Обычный пользователь'),
  sample('unverified', 'Почта не подтверждена'),
  sample('protected_user', 'Вход с 2FA'),
  sample('temporary', 'Временный запрет комментариев'),
  sample('permanent', 'Бессрочный запрет комментариев'),
  sample('moderator', 'Модератор', 'moderator'),
  sample('admin', 'Администратор', 'admin'),
  sample('owner', 'Владелец', 'owner'),
];
/** @typedef {ReturnType<typeof sample>} Account */

// register — регистрирует пользователя.
// Вход: username — логин пользователя; email — почтовый адрес; displayName — имя для отображения; password — пароль для проверки.
// Результат: без возвращаемого значения.
/** @param {string} username @param {string} email @param {string} displayName @param {string} password */
export function register(username, email, displayName, password) {
  const entry = sample(username, displayName + ' (@' + username + ')');
  entry.password = password;
  Object.assign(entry.profile, {
    id: crypto.randomUUID(),
    displayName,
    email,
    emailVerified: false,
    twoFactorEnabled: false,
  });
  accounts.push(entry);
}

// startMockLogin — запускает Mock форму входа.
// Вход: username — логин пользователя.
// Результат: без возвращаемого значения.
/** @param {string} [username] */
export function startMockLogin(username = 'zarya_test') {
  endMockLogin();
  sessionStorage.setItem(selectedKey, username);
  sessionStorage.setItem(
    storageKey,
    new Date(Date.now() + 8 * 3600000).toISOString(),
  );
}
// endMockLogin — завершает тестовый сеанс.
// Вход: нет параметров.
// Результат: без возвращаемого значения.
export function endMockLogin() {
  sessionStorage.removeItem(storageKey);
  sessionStorage.removeItem(selectedKey);
  sessionStorage.removeItem(factorKey);
  for (const entry of accounts) {
    entry.pendingUntil = 0;
  }
}
// readExpiry — считывает Expiry.
// Вход: нет параметров.
// Результат: результат операции readExpiry.
export function readExpiry() {
  const saved = sessionStorage.getItem(storageKey);
  if (saved === 'active') {
    startMockLogin();
    return sessionStorage.getItem(storageKey);
  }
  return saved && Date.parse(saved) > Date.now() ? saved : null;
}
// currentAccount — возвращает активную учётную запись.
// Вход: нет параметров.
// Результат: результат операции currentAccount.
export function currentAccount() {
  const selected = sessionStorage.getItem(selectedKey) ?? 'zarya_test';
  return readExpiry()
    ? accounts.find(
        (item) => item.profile.username === selected && !item.deleted,
      )
    : undefined;
}
// passChallenge — подтверждает дополнительную проверку входа.
// Вход: нет параметров.
// Результат: без возвращаемого значения.
export function passChallenge() {
  sessionStorage.setItem(factorKey, 'passed');
}

// snapshot — создаёт снимок текущего состояния.
// Вход: нет параметров.
// Результат: объект с полями state, user, capabilities, expiresAt, nextStep.
/** @returns {import('@zarya/auth').Session} */
export function snapshot() {
  const account = currentAccount();
  const user = account?.profile ?? null;
  const staff = Boolean(user && user.role !== 'user');
  const admin = user?.role === 'admin' || user?.role === 'owner';
  /** @type {import('@zarya/auth').Session['state']} */
  let state = 'anonymous';
  let nextStep = null;
  if (user) {
    if (!user.emailVerified) {
      state = 'email_verification_required';
      nextStep = 'verify_email';
    } else if (staff && !user.twoFactorEnabled) {
      state = 'two_factor_setup_required';
      nextStep = 'setup_2fa';
    } else if (user.twoFactorEnabled && !sessionStorage.getItem(factorKey)) {
      state = 'two_factor_required';
      nextStep = 'enter_2fa';
    } else {
      state = 'active';
    }
  }
  const active = state === 'active';
  return {
    state,
    user,
    capabilities: {
      canComment: active && (account?.banUntil ?? 0) <= Date.now(),
      canReact: active,
      canUseCms: active && admin,
      canModerate: active && staff,
      canManageUsers: active && admin,
    },
    expiresAt: readExpiry(),
    nextStep,
  };
}

export const mockAuth = {
  startLogin: startMockLogin,
  logout: endMockLogin,
  // choices — составляет список доступных вариантов.
  // Вход: нет параметров.
  // Результат: результат операции choices.
  choices: () =>
    accounts
      .filter((item) => !item.deleted)
      .map(({ profile, label }) => ({ id: profile.username, label })),
  factorHint:
    'Тестовый пароль Zarya123, код приложения 123456. Для нового аккаунта используйте заданный пароль.',
  emailHint:
    'Тестовый токен для выбранного аккаунта: verify-логин. Например, verify-unverified.',
  recoveryHint:
    'Тестовые токены для аккаунта с 2FA: password-protected_user и factor-protected_user.',
  notice:
    'Демонстрационный режим. Не вводите настоящие пароли. Изменения аккаунтов действуют до перезагрузки страницы.',
};
