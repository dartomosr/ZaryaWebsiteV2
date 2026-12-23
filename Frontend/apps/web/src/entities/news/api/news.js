// Модуль news.js — операции раздела api.
import {
  fetchPublicationJson,
  isRecord,
  isText,
  LOAD_ERROR,
  publicationUrl,
  readPublicationCard,
  readPublicationJson,
} from '../../../shared/api/publication.js';
import { apiBaseUrl } from '../../../shared/config/index.js';

export { LOAD_ERROR };

const NEWS_FIELDS = ['id', 'title', 'summary', 'publishedAt'];

// getNews — проверяет параметры страницы и загружает карточки новостей.
// Вход: page — номер страницы от 1 до 2147483647; pageSize — число карточек от 1 до 50; signal — прерывание HTTP-запроса.
// Результат: Promise — страница карточек публикаций.
/**
 * @param {{page?: number, pageSize?: number, signal?: AbortSignal}} [options]
 * @returns {Promise<import('./news.contract.js').NewsSummaryDto[]>}
 */
export async function getNews({ page = 1, pageSize = 12, signal } = {}) {
  const validPage = Number.isInteger(page) && page >= 1 && page <= 2147483647;
  const validPageSize =
    Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 50;
  if (!validPage || !validPageSize) {
    throw new Error(LOAD_ERROR);
  }

  const url = new URL('news', apiBaseUrl());
  url.searchParams.set('page', String(page));
  url.searchParams.set('pageSize', String(pageSize));

  try {
    const data = await readPublicationJson(
      await fetchPublicationJson(url, signal),
    );
    if (!Array.isArray(data) || data.length > pageSize) {
      throw new Error(LOAD_ERROR);
    }

    return data.map((item) => {
      if (!isRecord(item)) {
        throw new Error(LOAD_ERROR);
      }
      const coverField = Object.hasOwn(item, 'coverUrl')
        ? 'coverUrl'
        : 'urlToImage';
      const allowedFields = [...NEWS_FIELDS, coverField];
      if (Object.keys(item).some((key) => !allowedFields.includes(key))) {
        throw new Error(LOAD_ERROR);
      }
      return readPublicationCard(item, url, { allowMissingCover: true });
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new Error(LOAD_ERROR, { cause: error });
  }
}

// getNewsPublication — загружает статью и сопоставляет её идентификатор с запросом.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — данные публикации или null при отсутствии.
/**
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('./news.contract.js').NewsPublication | null>}
 */
export async function getNewsPublication(id, signal) {
  const url = publicationUrl('news', id);
  if (!url) {
    return null;
  }

  const response = await fetchPublicationJson(url, signal);
  if (response.status === 404) {
    return null;
  }
  const value = await readPublicationJson(response);
  const card = readPublicationCard(value, url, { allowMissingCover: true });
  const item = /** @type {Record<string, unknown>} */ (value);
  if (card.id !== id) {
    throw new Error(LOAD_ERROR);
  }
  if (Object.hasOwn(item, 'coverUrl')) {
    if (!isText(item.bodyMarkdown)) {
      throw new Error(LOAD_ERROR);
    }
    const publication = {
      ...card,
      ...(typeof item.commentsEnabled === 'boolean' && {
        commentsEnabled: item.commentsEnabled,
      }),
      bodyMarkdown: item.bodyMarkdown,
    };
    if (card.coverUrl === null) {
      return publication;
    }
    return {
      ...publication,
      ...(isText(item.coverAlt) && { coverAlt: item.coverAlt }),
      ...(isText(item.coverCaption) && { coverCaption: item.coverCaption }),
    };
  }
  return card;
}
