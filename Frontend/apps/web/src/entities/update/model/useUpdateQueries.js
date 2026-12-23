// Модуль useUpdateQueries.js — операции раздела model.
import { loadTopicDetails } from './topic-queue.js';
import { queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import {
  publicationQueryOptions,
  usePublicationFeed,
} from '../../../shared/api/usePublicationFeed.js';
import { uniquePublications } from '../../../shared/api/publication.js';
import { getUpdates, getUpdatePublication } from '../api/updates.js';

const PREVIEW_SIZE = 3;
// useLatestUpdates — управляет состоянием Latest обновления.
// Вход: нет параметров.
// Результат: результат операции useLatestUpdates.
export function useLatestUpdates() {
  return useQuery({
    ...publicationQueryOptions,
    queryKey: ['updates', 'latest', PREVIEW_SIZE],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return getUpdates(1, PREVIEW_SIZE, signal);
    },
    // select — выбирает элемент.
    // Вход: { items } — поля параметров компонента или запроса.
    // Результат: результат операции select.
    select: ({ items }) => {
      return uniquePublications(items).sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
      );
    },
  });
}

// useUpdatesFeed — управляет состоянием ленту выпусков.
// Вход: нет параметров.
// Результат: результат операции useUpdatesFeed.
export function useUpdatesFeed() {
  return usePublicationFeed('updates', getUpdates);
}

// updateOptions — обновляет Options.
// Вход: id — ключ искомого объекта.
// Результат: результат операции updateOptions.
/** @param {string} id */
function updateOptions(id) {
  return queryOptions({
    ...publicationQueryOptions,
    queryKey: ['updates', 'publication', id],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return getUpdatePublication(id, signal);
    },
  });
}

// useUpdateDetails — управляет состоянием версию игры подробности.
// Вход: id — ключ искомого объекта.
// Результат: результат операции useUpdateDetails.
/** @param {string} id */
export function useUpdateDetails(id) {
  return useQuery(updateOptions(id));
}

// useUpdateTopics — управляет состоянием версию игры Topics.
// Вход: ids — Ids; topic — раздел выпуска.
// Результат: объект с полями matches, loading, error, retry.
/** @param {string[]} ids @param {string} topic */
export function useUpdateTopics(ids, topic) {
  const queries = useQueries({
    queries: ids.map((id) => {
      return {
        ...updateOptions(id),
        queryFn: ({ signal }) => {
          return loadTopicDetails(id, signal);
        },
      };
    }),
  });
  const matches = new Set(
    ids.filter((_, index) =>
      queries[index].data?.sections.some(({ title }) => title === topic),
    ),
  );
  const failed = queries.filter(({ isError }) => isError);
  return {
    matches,
    loading: queries.some(({ isFetching }) => isFetching),
    error: failed.length > 0,
    // retry — повторяет неудавшуюся операцию.
    // Вход: нет параметров.
    // Результат: без возвращаемого значения.
    retry: () => {
      for (const query of failed) {
        void query.refetch();
      }
    },
  };
}
