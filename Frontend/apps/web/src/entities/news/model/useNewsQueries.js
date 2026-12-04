import { useQuery } from '@tanstack/react-query';
import {
  publicationQueryOptions,
  usePublicationFeed,
} from '../../../shared/api/usePublicationFeed.js';
import { uniquePublications } from '../../../shared/api/publication.js';
import { getNews } from '../api/news.js';

const PREVIEW_SIZE = 3;
export function useLatestNews() {
  const query = useQuery({
    ...publicationQueryOptions,
    queryKey: ['news', 'latest', PREVIEW_SIZE],
    queryFn: ({ signal }) => getNews({ pageSize: PREVIEW_SIZE, signal }),
    select: uniquePublications,
  });

  return {
    items: query.data ?? [],
    loading: query.isFetching,
    error: query.isError && !query.isFetching,
    retry: () => void query.refetch({ cancelRefetch: false }),
  };
}

export function useNewsFeed() {
  return usePublicationFeed(
    'news',
    async (page, pageSize, signal) => {
      const items = await getNews({ page, pageSize, signal });
      return { items, nextPage: items.length === pageSize ? page + 1 : null };
    },
    // Scroll restoration needs the loaded pages even after a long read.
    { gcTime: Infinity },
  );
}
