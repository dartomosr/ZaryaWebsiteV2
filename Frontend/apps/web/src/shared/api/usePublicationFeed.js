import { useInfiniteQuery } from '@tanstack/react-query';
import { uniquePublications } from './publication.js';

export const publicationQueryOptions = /** @type {const} */ ({
  staleTime: 60_000,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
});

const FEED_PAGE_SIZE = 12;

/**
 * @template {{ id: string }} T
 * @param {'news' | 'updates'} collection
 * @param {(page: number, pageSize: number, signal: AbortSignal) =>
 *   Promise<{ items: T[], nextPage: number | null }>} loadPage
 * @param {{ gcTime?: number }} [options]
 */
export function usePublicationFeed(collection, loadPage, options) {
  const query = useInfiniteQuery({
    ...publicationQueryOptions,
    queryKey: [collection, 'feed', FEED_PAGE_SIZE],
    ...options,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      loadPage(pageParam, FEED_PAGE_SIZE, signal),
    getNextPageParam: ({ nextPage }) => nextPage ?? undefined,
  });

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
