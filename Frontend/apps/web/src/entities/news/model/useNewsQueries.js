// Модуль useNewsQueries.js — операции раздела model.
import { useQuery } from '@tanstack/react-query';
import {
  publicationQueryOptions,
  usePublicationFeed,
} from '../../../shared/api/usePublicationFeed.js';
import { uniquePublications } from '../../../shared/api/publication.js';
import { getNews } from '../api/news.js';

const PREVIEW_SIZE = 3;
// useLatestNews — управляет состоянием Latest новости.
// Вход: нет параметров.
// Результат: объект с полями items, loading, error, retry.
export function useLatestNews() {
  const query = useQuery({
    ...publicationQueryOptions,
    queryKey: ['news', 'latest', PREVIEW_SIZE],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return getNews({ pageSize: PREVIEW_SIZE, signal });
    },
    select: uniquePublications,
  });

  return {
    items: query.data ?? [],
    loading: query.isFetching,
    error: query.isError && !query.isFetching,
    // retry — повторяет неудавшуюся операцию.
    // Вход: нет параметров.
    // Результат: без возвращаемого значения.
    retry: () => {
      void query.refetch({ cancelRefetch: false });
    },
  };
}

// useNewsFeed — загружает страницы новостей при прокрутке.
// Вход: forPublication.
// Результат: результат операции useNewsFeed.
/** @param {{ forPublication?: boolean }} [options] */
export function useNewsFeed({ forPublication = false } = {}) {
  return usePublicationFeed(
    'news',
    async (page, pageSize, signal) => {
      const items = await getNews({ page, pageSize, signal });
      return { items, nextPage: items.length === pageSize ? page + 1 : null };
    },
    // Keep the list's loaded pages intact while the article looks up its neighbors.
    forPublication ? { isolated: true } : { gcTime: Infinity },
  );
}
