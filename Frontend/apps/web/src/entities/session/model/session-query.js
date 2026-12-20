import { queryOptions } from '@tanstack/react-query';
import { getSession } from '../api/session.js';

export const sessionQuery = queryOptions({
  queryKey: ['auth', 'session'],
  queryFn: ({ signal }) => {
    return getSession(signal);
  },
  retry: false,
  refetchInterval: ({ state }) => {
    const expiresAt = Date.parse(state.data?.expiresAt ?? '');
    const remaining = expiresAt - Date.now();
    if (state.status === 'success' && remaining > 0) {
      return Math.ceil(remaining);
    }

    return false;
  },
});
