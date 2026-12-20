import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { sessionQuery } from '../../../entities/session/index.js';
import {
  messages,
  reactions,
  saveChange,
  SessionExpired,
} from './discussion.js';

/** @typedef {import('./discussion.js').Message} Message */
/** @typedef {{ path: string, account?: string, canWrite: boolean }} Access */

/** @param {string} path */
export function useDiscussionChange(path) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveChange,
    retry: false,
    onSuccess: (_, change) => {
      const resource = change.path.endsWith('/reaction')
        ? 'reactions'
        : 'comments';
      return client.invalidateQueries({
        queryKey: ['discussion', path, resource],
      });
    },
    onError: async (error) => {
      if (error instanceof SessionExpired) {
        await client.resetQueries({ queryKey: sessionQuery.queryKey });
      }
    },
  });
}

/** @param {Access} access @param {boolean} enabled */
export function useReactions(access, enabled) {
  const { path } = access;
  return useQuery({
    enabled,
    queryKey: ['discussion', path, 'reactions', access.account],
    queryFn: ({ signal }) => {
      return reactions(path, signal);
    },
    retry: false,
    gcTime: 0,
  });
}

/** @param {Access} access @param {Message} [root] */
export function useThread(access, root) {
  let path;
  if (root) {
    path = 'comments/' + encodeURIComponent(root.id) + '/replies';
  } else {
    path = access.path + '/comments';
  }
  return useInfiniteQuery({
    queryKey: ['discussion', access.path, 'comments', root?.id],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      return messages(path, pageParam, signal);
    },
    getNextPageParam: (last) => last.nextPage,
    retry: false,
  });
}
