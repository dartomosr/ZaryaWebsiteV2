import { useQuery } from '@tanstack/react-query';
import {
  publicationQueryOptions,
  usePublicationFeed,
} from '../../../shared/api/usePublicationFeed.js';
import { uniquePublications } from '../../../shared/api/publication.js';
import { getUpdates } from '../api/updates.js';

const PREVIEW_SIZE = 3;
export function useLatestUpdates() {
  return useQuery({
    ...publicationQueryOptions,
    queryKey: ['updates', 'latest', PREVIEW_SIZE],
    queryFn: ({ signal }) => getUpdates(1, PREVIEW_SIZE, signal),
    select: ({ items }) =>
      uniquePublications(items).sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
      ),
  });
}

export function useUpdatesFeed() {
  return usePublicationFeed('updates', getUpdates);
}
