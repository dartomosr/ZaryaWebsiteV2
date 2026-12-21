import { loadTopicDetails } from './topic-queue.js';
import { queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import {
  publicationQueryOptions,
  usePublicationFeed,
} from '../../../shared/api/usePublicationFeed.js';
import { uniquePublications } from '../../../shared/api/publication.js';
import { getUpdates, getUpdatePublication } from '../api/updates.js';

const PREVIEW_SIZE = 3;
export function useLatestUpdates() {
  return useQuery({
    ...publicationQueryOptions,
    queryKey: ['updates', 'latest', PREVIEW_SIZE],
    queryFn: ({ signal }) => {
      return getUpdates(1, PREVIEW_SIZE, signal);
    },
    select: ({ items }) => {
      return uniquePublications(items).sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
      );
    },
  });
}

export function useUpdatesFeed() {
  return usePublicationFeed('updates', getUpdates);
}

/** @param {string} id */
function updateOptions(id) {
  return queryOptions({
    ...publicationQueryOptions,
    queryKey: ['updates', 'publication', id],
    queryFn: ({ signal }) => {
      return getUpdatePublication(id, signal);
    },
  });
}

/** @param {string} id */
export function useUpdateDetails(id) {
  return useQuery(updateOptions(id));
}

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
    retry: () => {
      for (const query of failed) {
        void query.refetch();
      }
    },
  };
}
