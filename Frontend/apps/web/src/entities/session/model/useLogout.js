// Модуль useLogout.js — операции раздела model.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logout } from '../api/session.js';
import { profileQueryKey } from './profile-query.js';
import { sessionQuery } from './session-query.js';

// useLogout — управляет состоянием Logout.
// Вход: signOut — Sign Out.
// Результат: результат операции useLogout.
/** @param {() => void | Promise<void>} [signOut] */
export function useLogout(signOut = logout) {
  const queryClient = useQueryClient();
  return useMutation({
    // mutationFn — отправляет изменение данных на сервер.
    // Вход: нет параметров.
    // Результат: Promise — результат операции mutationFn.
    mutationFn: async () => {
      return signOut();
    },
    // onSuccess — обрабатывает успешное завершение запроса.
    // Вход: нет параметров.
    // Результат: Promise — без возвращаемого значения.
    onSuccess: async () => {
      const refresh = queryClient.resetQueries({
        queryKey: sessionQuery.queryKey,
      });
      await queryClient.cancelQueries({ queryKey: profileQueryKey });
      queryClient.removeQueries({ queryKey: profileQueryKey });
      await refresh;
    },
  });
}
