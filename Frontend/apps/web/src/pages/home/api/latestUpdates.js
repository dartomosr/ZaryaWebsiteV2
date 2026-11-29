import { apiBaseUrl } from '../../../shared/config/index.js';

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   summary: string,
 *   publishedAt: string,
 *   version?: string,
 * }} UpdatePreview
 */

const PREVIEW_SIZE = 3;

/** @param {AbortSignal} signal */
export async function getLatestUpdates(signal) {
  const url = new URL('updates', apiBaseUrl());
  url.searchParams.set('page', '1');
  url.searchParams.set('pageSize', String(PREVIEW_SIZE));

  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Не удалось загрузить обновления.');
  }

  const result = await response.json();
  // Текущий сервер возвращает массив, проект контракта оборачивает его в items.
  const items = Array.isArray(result) ? result : result?.items;
  if (!Array.isArray(items) || !items.every(isUpdatePreview)) {
    throw new Error('Некорректный ответ со списком обновлений.');
  }

  const uniqueItems = new Map(items.map((item) => [item.id, item]));
  return [...uniqueItems.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, PREVIEW_SIZE);
}

/**
 * @param {unknown} value
 * @returns {value is UpdatePreview}
 */
function isUpdatePreview(value) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const item = /** @type {Record<string, unknown>} */ (value);
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.title === 'string' &&
    typeof item.summary === 'string' &&
    typeof item.publishedAt === 'string' &&
    Number.isFinite(Date.parse(item.publishedAt)) &&
    (item.version === undefined || typeof item.version === 'string')
  );
}
