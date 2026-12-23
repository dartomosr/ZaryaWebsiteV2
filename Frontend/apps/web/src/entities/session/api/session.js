// Модуль session.js — операции раздела api.
import { createAuthApi, isProfile, ProfileAccessError } from '@zarya/auth';
import { apiBaseUrl } from '../../../shared/config/index.js';
export { ProfileAccessError };
/** @typedef {import('@zarya/auth').UserProfile} UserProfile */
/** @typedef {import('@zarya/auth').Session} Session */
export const auth = createAuthApi(apiBaseUrl);
export const { getSession, getCsrfToken, startLogin, logout } = auth;
// getProfile — получает профиль.
// Вход: userId — ключ пользователя; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции getProfile.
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
