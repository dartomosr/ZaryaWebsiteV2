import { queryOptions } from '@tanstack/react-query';
import { getSession } from '../api/session.js';

export const sessionQuery = queryOptions({
  queryKey: ['auth', 'session'],
  queryFn: ({ signal }) => getSession(signal),
  retry: false,
  refetchInterval: ({ state }) => {
    const expiresAt = Date.parse(state.data?.expiresAt ?? '');
    const remaining = expiresAt - Date.now();
    return state.status === 'success' && remaining > 0
      ? Math.ceil(remaining)
      : false;
  },
});
