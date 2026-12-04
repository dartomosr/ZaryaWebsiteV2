import { apiBaseUrl } from '../config/index.js';

export const LOAD_ERROR =
  'Не удалось выполнить операцию. Повторите попытку позже';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

export const publicationDate = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
});

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * @param {unknown} value
 * @param {boolean} [allowDateOnly]
 */
export function isPublicationDate(value, allowDateOnly = false) {
  if (typeof value !== 'string') {
    return false;
  }
  if (allowDateOnly && DATE_PATTERN.test(value)) {
    const date = new Date(value);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }
  return DATE_TIME_PATTERN.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {URL} url
 */
export function readCoverUrl(value, url) {
  if (typeof value !== 'string' || !value || /[\s\\]/.test(value)) {
    throw new Error(LOAD_ERROR);
  }
  const cover = new URL(value, url.origin + '/');
  if (cover.protocol !== 'http:' && cover.protocol !== 'https:') {
    throw new Error(LOAD_ERROR);
  }
  return cover.href;
}

/**
 * @param {unknown} value
 * @param {URL} url
 * @param {{ allowMissingCover?: boolean }} [options]
 */
export function readPublicationCard(
  value,
  url,
  { allowMissingCover = false } = {},
) {
  if (!isRecord(value)) {
    throw new Error(LOAD_ERROR);
  }
  const item = value;
  const legacy =
    Object.hasOwn(item, 'urlToImage') && !Object.hasOwn(item, 'coverUrl');
  const cover = legacy ? item.urlToImage : item.coverUrl;
  const { id, title, summary, publishedAt } = item;

  if (
    !isText(id) ||
    id.length > 128 ||
    id === '.' ||
    id === '..' ||
    !isText(title) ||
    !isText(summary) ||
    typeof publishedAt !== 'string' ||
    !isPublicationDate(publishedAt, legacy)
  ) {
    throw new Error(LOAD_ERROR);
  }

  return {
    id,
    title,
    summary,
    publishedAt,
    coverUrl:
      allowMissingCover && cover === null ? null : readCoverUrl(cover, url),
  };
}

/**
 * @param {'news' | 'updates'} collection
 * @param {string} id
 */
export function publicationUrl(collection, id) {
  if (!id || id.length > 128 || id === '.' || id === '..') {
    return null;
  }
  return new URL(collection + '/' + encodeURIComponent(id), apiBaseUrl());
}

/**
 * @param {URL} url
 * @param {AbortSignal} [signal]
 */
export function fetchPublicationJson(url, signal) {
  return fetch(url, { signal, headers: { Accept: 'application/json' } });
}

/**
 * @param {Response} response
 * @returns {Promise<unknown>}
 */
export async function readPublicationJson(response) {
  const contentType = response.headers.get('content-type') ?? '';
  const mediaType = contentType.split(';', 1)[0].trim().toLowerCase();
  if (!response.ok || mediaType !== 'application/json') {
    throw new Error(LOAD_ERROR);
  }
  return response.json();
}

/** @template {{ id: string }} T @param {T[]} items */
export function uniquePublications(items) {
  const seenIds = new Set();
  return items.filter(({ id }) => {
    if (seenIds.has(id)) {
      return false;
    }
    seenIds.add(id);
    return true;
  });
}
