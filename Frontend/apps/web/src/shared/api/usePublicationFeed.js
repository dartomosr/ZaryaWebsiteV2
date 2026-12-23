// Модуль usePublicationFeed.js — операции раздела api.
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { uniquePublications } from './publication.js';

export const publicationQueryOptions = /** @type {const} */ ({
  staleTime: 60_000,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
});

const FEED_PAGE_SIZE = 12;

// usePublicationFeed — управляет состоянием публикацию Feed.
// Вход: collection — Collection; loadPage — Load страницу; { gcTime, isolated} — поля параметров компонента или запроса.
// Результат: объект с полями items, loading, error, hasMore, loadMore.
/**
 * @template {{ id: string }} T
 * @param {'news' | 'updates'} collection
 * @param {(page: number, pageSize: number, signal: AbortSignal) =>
 *   Promise<{ items: T[], nextPage: number | null }>} loadPage
 * @param {{ gcTime?: number, isolated?: boolean }} [options]
 */
export function usePublicationFeed(
  collection,
  loadPage,
  { gcTime, isolated = false } = {},
) {
  const queryClient = useQueryClient();
  const feedKey = [collection, 'feed', FEED_PAGE_SIZE];
  /** @type {import('@tanstack/react-query').InfiniteData<{ items: T[], nextPage: number | null }, number> | undefined} */
  const cachedFeed = isolated ? queryClient.getQueryData(feedKey) : undefined;
  // feedUpdatedAt — определяет время последнего обновления ленты.
  // Вход: нет параметров.
  // Результат: результат операции feedUpdatedAt.
  function feedUpdatedAt() {
    return queryClient.getQueryState(feedKey)?.dataUpdatedAt;
  }

  const query = useInfiniteQuery({
    ...publicationQueryOptions,
    queryKey: isolated ? [...feedKey, 'continuation'] : feedKey,
    gcTime,
    initialData: cachedFeed,
    initialDataUpdatedAt: isolated ? feedUpdatedAt : undefined,
    initialPageParam: 1,
    // queryFn — загружает данные для кеша запроса.
    // Вход: { pageParam, signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ pageParam, signal }) => {
      return loadPage(pageParam, FEED_PAGE_SIZE, signal);
    },
    // getNextPageParam — получает Next страницу Param.
    // Вход: { nextPage } — поля параметров компонента или запроса.
    // Результат: результат операции getNextPageParam.
    getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
  });

  // loadMore — запрашивает следующую страницу.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function loadMore() {
    if (query.isError && !query.isFetchNextPageError) {
      void query.refetch({ cancelRefetch: false });
      return;
    }
    if (query.hasNextPage) {
      void query.fetchNextPage({ cancelRefetch: false });
    }
  }

  return {
    items: uniquePublications(
      query.data?.pages.flatMap(({ items }) => items) ?? [],
    ),
    loading: query.isFetching,
    error: query.isError && !query.isFetching,
    hasMore: query.hasNextPage || query.isPending || query.isError,
    loadMore,
  };
}
