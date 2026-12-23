// Модуль usePublication.js — запрашивает выбранную публикацию и отслеживает состояние загрузки.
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

// usePublication — запрашивает выбранную публикацию и отслеживает состояние загрузки.
// Вход: collection — Collection; id — ключ искомого объекта.
// Результат: результат операции usePublication.
/** @param {'news'|'updates'} collection @param {string} id */
export function usePublication(collection, id) {
  const getPublication =
    collection === 'news' ? getNewsPublication : getUpdatePublication;
  return useQuery(
    /** @type {import('@tanstack/react-query').UseQueryOptions<Publication | null>} */ ({
      queryKey: [collection, 'publication', id],
      // queryFn — загружает данные для кеша запроса.
      // Вход: { signal } — поля параметров компонента или запроса.
      // Результат: результат операции queryFn.
      queryFn: ({ signal }) => {
        return getPublication(id, signal);
      },
      staleTime: 60_000,
      retry: false,
      networkMode: 'always',
    }),
  );
}
