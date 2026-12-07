import { queryOptions } from '@tanstack/react-query';
import { getProfile } from '../api/session.js';

export const profileQuery = queryOptions({
  queryKey: ['auth', 'profile'],
  queryFn: ({ signal }) => getProfile(signal),
  retry: false,
});
