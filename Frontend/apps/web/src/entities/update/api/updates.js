// Модуль updates.js — операции раздела api.
import {
  fetchPublicationJson,
  isRecord,
  isPublicationDate,
  isText,
  LOAD_ERROR,
  publicationUrl,
  readPublicationCard,
  readPublicationJson,
} from '../../../shared/api/publication.js';
import { apiBaseUrl } from '../../../shared/config/index.js';

export const sectionTitles = Object.freeze({
  newFeatures: 'Нововведения',
  changes: 'Изменения',
  fixes: 'Исправления',
  balance: 'Баланс',
});

// readUpdateCard — считывает версию игры карточку.
// Вход: value — проверяемое значение; url — адрес ресурса.
// Результат: объект с полями version.
/**
 * @param {unknown} value
 * @param {URL} url
 */
function readUpdateCard(value, url) {
  const card = readPublicationCard(value, url, { allowMissingCover: true });
  const item = /** @type {Record<string, unknown>} */ (value);
  if (!Object.hasOwn(item, 'coverUrl')) {
    return { ...card, version: null };
  }
  if (!isText(item.version)) {
    throw new Error(LOAD_ERROR);
  }
  return { ...card, version: item.version };
}

/** @typedef {ReturnType<typeof readUpdateCard>} UpdateListItem */

// getUpdates — загружает страницу обновлений и определяет наличие следующей.
// Вход: page — номер страницы от единицы; pageSize — максимум записей на странице; signal — сигнал отмены загрузки.
// Результат: Promise — страница карточек публикаций.
/**
 * @param {number} page
 * @param {number} pageSize
 * @param {AbortSignal} [signal]
 */
export async function getUpdates(page, pageSize, signal) {
  const url = new URL('updates', apiBaseUrl());
  url.searchParams.set('page', String(page));
  url.searchParams.set('pageSize', String(pageSize));

  const value = await readPublicationJson(
    await fetchPublicationJson(url, signal),
  );
  if (Array.isArray(value) && value.length <= pageSize) {
    return {
      items: value.map((item) => readUpdateCard(item, url)),
      nextPage: value.length === pageSize ? page + 1 : null,
    };
  }

  if (!isRecord(value)) {
    throw new Error(LOAD_ERROR);
  }
  const result = value;
  const { items, nextPage } = result;
  if (
    !Array.isArray(items) ||
    items.length > pageSize ||
    result.page !== page ||
    result.pageSize !== pageSize ||
    (nextPage !== null && nextPage !== page + 1)
  ) {
    throw new Error(LOAD_ERROR);
  }
  return { items: items.map((item) => readUpdateCard(item, url)), nextPage };
}

// getUpdatePublication — запрашивает подробности выбранной версии игры.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — данные публикации или null при отсутствии.
/**
 * @param {string} id
 * @param {AbortSignal} [signal]
 */
export async function getUpdatePublication(id, signal) {
  const url = publicationUrl('updates', id);
  if (!url) {
    return null;
  }

  const response = await fetchPublicationJson(url, signal);
  if (response.status === 404) {
    return null;
  }
  const value = await readPublicationJson(response);
  const card = readUpdateCard(value, url);
  if (card.id !== id) {
    throw new Error(LOAD_ERROR);
  }

  const item = /** @type {Record<string, unknown>} */ (value);
  /** @type {{ title: string, markdown: string }[]} */
  const sections = [];
  const commentsEnabled = item.commentsEnabled === true;
  if (card.version === null) {
    return { ...card, commentsEnabled, sections, releaseDate: null };
  }
  if (!isRecord(item.sections)) {
    throw new Error(LOAD_ERROR);
  }
  const sectionValues = item.sections;
  for (const [key, title] of Object.entries(sectionTitles)) {
    const markdown = sectionValues[key];
    if (isText(markdown)) {
      sections.push({ title, markdown });
    }
  }
  if (sections.length === 0) {
    throw new Error(LOAD_ERROR);
  }
  const releaseDate = item.releaseDate;
  if (
    releaseDate !== null &&
    (typeof releaseDate !== 'string' ||
      releaseDate.length !== 10 ||
      !isPublicationDate(releaseDate, true))
  ) {
    throw new Error(LOAD_ERROR);
  }
  return { ...card, commentsEnabled, sections, releaseDate };
}
