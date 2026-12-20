import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logout } from '../api/session.js';
import { profileQueryKey } from './profile-query.js';
import { sessionQuery } from './session-query.js';

/** @param {() => void | Promise<void>} [signOut] */
export function useLogout(signOut = logout) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return signOut();
    },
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
