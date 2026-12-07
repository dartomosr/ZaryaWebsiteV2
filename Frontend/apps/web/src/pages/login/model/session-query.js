import { queryOptions } from '@tanstack/react-query';
import { getSession } from '../api/session.js';

export const sessionQuery = queryOptions({
  queryKey: ['auth', 'session'],
  queryFn: ({ signal }) => getSession(signal),
  retry: false,
});
