import { useQueryClient } from '@tanstack/react-query';
import { sessionQuery } from './session-query.js';
import { profileQueryKey } from './profile-query.js';

export function useAccountRefresh() {
  const client = useQueryClient();
  return async function refresh() {
    await client.invalidateQueries({ queryKey: sessionQuery.queryKey });
    const session = client.getQueryData(sessionQuery.queryKey);
    if (session?.state !== 'active') {
      client.removeQueries({ queryKey: profileQueryKey });
    } else {
      await client.invalidateQueries({ queryKey: profileQueryKey });
    }
    await client.invalidateQueries({ queryKey: ['discussion'] });
  };
}
