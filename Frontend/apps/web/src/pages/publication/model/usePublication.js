import { useQuery } from '@tanstack/react-query';
import { getNewsPublication } from '../../../entities/news/index.js';
import { getUpdatePublication } from '../../../entities/update/index.js';
/**
 * @typedef {{
 *   title: string,
 *   summary: string,
 *   publishedAt: string,
 *   coverUrl: string | null,
 *   commentsEnabled?: boolean,
 *   coverAlt?: string,
 *   coverCaption?: string,
 *   version?: string | null,
 *   releaseDate?: string | null,
 *   bodyMarkdown?: string,
 *   sections?: { title: string, markdown: string }[],
 * }} Publication
 */

/** @param {'news'|'updates'} collection @param {string} id */
export function usePublication(collection, id) {
  const getPublication =
    collection === 'news' ? getNewsPublication : getUpdatePublication;
  return useQuery(
    /** @type {import('@tanstack/react-query').UseQueryOptions<Publication | null>} */ ({
      queryKey: [collection, 'publication', id],
      queryFn: ({ signal }) => {
        return getPublication(id, signal);
      },
      staleTime: 60_000,
      retry: false,
      networkMode: 'always',
    }),
  );
}
