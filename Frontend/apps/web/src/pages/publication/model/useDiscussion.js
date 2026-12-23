// Модуль useDiscussion.js — операции раздела model.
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

// useDiscussionChange — управляет состоянием обсуждение изменение.
// Вход: path — путь к ресурсу.
// Результат: результат операции useDiscussionChange.
/** @param {string} path */
export function useDiscussionChange(path) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveChange,
    retry: false,
    // onSuccess — обрабатывает успешное завершение запроса.
    // Вход: _ — _; change — изменение.
    // Результат: результат операции onSuccess.
    onSuccess: (_, change) => {
      const resource = change.path.endsWith('/reaction')
        ? 'reactions'
        : 'comments';
      return client.invalidateQueries({
        queryKey: ['discussion', path, resource],
      });
    },
    // onError — обрабатывает сбой запроса.
    // Вход: error — причина сбоя.
    // Результат: Promise — без возвращаемого значения.
    onError: async (error) => {
      if (error instanceof SessionExpired) {
        await client.resetQueries({ queryKey: sessionQuery.queryKey });
      }
    },
  });
}

// useReactions — управляет состоянием Reactions.
// Вход: access — доступные действия; enabled — признак включения.
// Результат: результат операции useReactions.
/** @param {Access} access @param {boolean} enabled */
export function useReactions(access, enabled) {
  const { path } = access;
  return useQuery({
    enabled,
    queryKey: ['discussion', path, 'reactions', access.account],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return reactions(path, signal);
    },
    retry: false,
    gcTime: 0,
  });
}

// useThread — управляет состоянием ветвь обсуждения.
// Вход: access — доступные действия; root — корневой каталог или узел.
// Результат: результат операции useThread.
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
    // queryFn — загружает данные для кеша запроса.
    // Вход: { pageParam, signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ pageParam, signal }) => {
      return messages(path, pageParam, signal);
    },
    // getNextPageParam — получает Next страницу Param.
    // Вход: last — Last.
    // Результат: результат операции getNextPageParam.
    getNextPageParam: (last) => last.nextPage,
    retry: false,
  });
}
