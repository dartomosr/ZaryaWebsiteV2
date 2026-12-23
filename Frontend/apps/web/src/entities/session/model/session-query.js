// Модуль session-query.js — операции раздела model.
import { queryOptions } from '@tanstack/react-query';
import { getSession } from '../api/session.js';

export const sessionQuery = queryOptions({
  queryKey: ['auth', 'session'],
  // queryFn — загружает данные для кеша запроса.
  // Вход: { signal } — поля параметров компонента или запроса.
  // Результат: результат операции queryFn.
  queryFn: ({ signal }) => {
    return getSession(signal);
  },
  retry: false,
  // refetchInterval — определяет задержку следующего обновления.
  // Вход: { state } — поля параметров компонента или запроса.
  // Результат: результат операции refetchInterval.
  refetchInterval: ({ state }) => {
    const expiresAt = Date.parse(state.data?.expiresAt ?? '');
    const remaining = expiresAt - Date.now();
    if (state.status === 'success' && remaining > 0) {
      return Math.ceil(remaining);
    }

    return false;
  },
});
