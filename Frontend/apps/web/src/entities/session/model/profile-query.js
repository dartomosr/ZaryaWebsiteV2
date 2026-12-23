// Модуль profile-query.js — операции раздела model.
import { queryOptions, skipToken } from '@tanstack/react-query';
import { getProfile, ProfileAccessError } from '../api/session.js';
import { sessionQuery } from './session-query.js';

export const profileQueryKey = ['auth', 'profile'];

// profileQuery — настраивает получение профиля.
// Вход: userId — ключ пользователя.
// Результат: результат операции profileQuery.
/** @param {string | undefined} userId */
export function profileQuery(userId) {
  return queryOptions({
    queryKey: [...profileQueryKey, userId],
    queryFn: userId ? loadProfile(userId) : skipToken,
    retry: false,
  });
}

// loadProfile — загружает профиль.
// Вход: userId — ключ пользователя.
// Результат: результат операции loadProfile.
/** @param {string} userId */
function loadProfile(userId) {
  /** @param {import('@tanstack/react-query').QueryFunctionContext} context */
  return async ({ signal, client }) => {
    try {
      return await getProfile(userId, signal);
    } catch (error) {
      if (error instanceof ProfileAccessError) {
        void client.invalidateQueries({
          queryKey: sessionQuery.queryKey,
        });
      }
      throw error;
    }
  };
}
