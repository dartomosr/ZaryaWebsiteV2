// Модуль media.js — операции раздела api.
import { AuthError } from '@zarya/auth';
import { apiBaseUrl, auth } from '../../api.js';

/** @typedef {{id:string,url:string,fileName:string,mimeType:keyof typeof formats,sizeBytes:number,createdAt:string,usageCount:number}} MediaAsset */
/** @typedef {{kind:keyof typeof kinds,scope:keyof typeof scopes,resourceId:string,title:string}} Reference */
/** @typedef {{items:MediaAsset[],page:number,pageSize:number,nextPage:number|null}} MediaPage */

const root = 'cms/media';
export const formats = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};
export const maxBytes = 5 * 1024 * 1024;
export const kinds = {
  news: 'Новость',
  update: 'Обновление',
  faq: 'FAQ',
  presskit: 'PressKit',
  'game-summary': 'Описание игры',
  other: 'Материал',
};
export const scopes = {
  published: 'Опубликовано',
  draft: 'Черновик',
  revision: 'Редакция',
  archive: 'Архив',
};

// path — составляет путь к записи.
// Вход: id — ключ искомого объекта.
// Результат: результат операции path.
/** @param {string} id */
function path(id) {
  if (!id || id.length > 128 || id === '.' || id === '..') {
    throw new Error('Некорректный идентификатор файла.');
  }
  return root + '/' + encodeURIComponent(id);
}

// read — читает значение из источника.
// Вход: endpoint — Endpoint; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции read.
/** @param {string} endpoint @param {AbortSignal} signal */
async function read(endpoint, signal) {
  const response = await fetch(new URL(endpoint, apiBaseUrl()), {
    signal,
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
  if (response.status !== 200) {
    throw new AuthError(
      response.status,
      'Не удалось получить данные медиатеки.',
    );
  }
  return response;
}

// asset — формирует запись медиатеки.
// Вход: value — проверяемое значение.
// Результат: результат операции asset.
/** @param {unknown} value @returns {MediaAsset} */
function asset(value) {
  const item = /** @type {MediaAsset} */ (value);
  const invalidDataMessage = 'Некорректное описание изображения.';
  if (
    !item ||
    typeof item.id !== 'string' ||
    !item.id.trim() ||
    item.id.length > 128 ||
    item.id === '.' ||
    item.id === '..'
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof item.fileName !== 'string' ||
    !item.fileName.trim() ||
    typeof item.mimeType !== 'string' ||
    !Object.hasOwn(formats, item.mimeType)
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    typeof item.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(item.createdAt)) ||
    !Number.isInteger(item.usageCount) ||
    item.usageCount < 0
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    !Number.isInteger(item.sizeBytes) ||
    item.sizeBytes < 1 ||
    item.sizeBytes > maxBytes
  ) {
    throw new Error(invalidDataMessage);
  }

  if (typeof item.url !== 'string' || /[\s\\]/.test(item.url)) {
    throw new Error(invalidDataMessage);
  }
  const url = new URL(item.url);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/api/images/' + encodeURIComponent(item.id) ||
    url.search ||
    url.hash
  ) {
    throw new Error('Некорректный адрес изображения.');
  }
  return item;
}

// listMedia — выбирает список медиатеку.
// Вход: page — номер страницы от единицы; signal — сигнал отмены загрузки.
// Результат: Promise — объект с полями items.
/** @param {number} page @param {AbortSignal} signal */
export async function listMedia(page, signal) {
  const response = await read(root + '?page=' + page + '&pageSize=12', signal);
  const data = /** @type {MediaPage} */ (await response.json());
  if (
    !data ||
    data.page !== page ||
    !Number.isInteger(data.pageSize) ||
    data.pageSize < 1 ||
    data.pageSize > 50
  ) {
    throw new Error('Некорректная страница медиатеки.');
  }

  if (
    !Array.isArray(data.items) ||
    data.items.length > data.pageSize ||
    (data.nextPage !== null &&
      (!Number.isInteger(data.nextPage) || data.nextPage <= page))
  ) {
    throw new Error('Некорректная страница медиатеки.');
  }
  const items = data.items.map(asset);
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    throw new Error('Повтор идентификатора изображения.');
  }
  return { ...data, items };
}

// listReferences — выбирает список References.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции listReferences.
/** @param {string} id @param {AbortSignal} signal */
export async function listReferences(id, signal) {
  const response = await read(path(id) + '/references', signal);
  const { items } = /** @type {{items:Reference[]}} */ (await response.json());
  if (!Array.isArray(items)) {
    throw new Error('Некорректные данные об использовании файла.');
  }

  if (
    items.some((item) => {
      if (
        !item ||
        typeof item.kind !== 'string' ||
        !Object.hasOwn(kinds, item.kind)
      ) {
        return true;
      }
      if (
        typeof item.scope !== 'string' ||
        !Object.hasOwn(scopes, item.scope)
      ) {
        return true;
      }
      return (
        typeof item.resourceId !== 'string' ||
        !item.resourceId.trim() ||
        typeof item.title !== 'string'
      );
    })
  ) {
    throw new Error('Некорректные данные об использовании файла.');
  }
  return items;
}

// getPreview — получает предпросмотр.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции getPreview.
/** @param {string} id @param {AbortSignal} signal */
export async function getPreview(id, signal) {
  const response = await read(path(id) + '/content', signal);
  const data = await response.blob();
  if (
    !Object.hasOwn(formats, data.type) ||
    data.size < 1 ||
    data.size > maxBytes
  ) {
    throw new Error('Не удалось прочитать изображение.');
  }
  return data;
}

// fileError — формирует объяснение ошибки загрузки файла.
// Вход: file — выбранный файл.
// Результат: результат операции fileError.
/** @param {File} file */
export function fileError(file) {
  if (!Object.hasOwn(formats, file.type)) {
    return 'Выберите изображение JPEG, PNG или WebP.';
  }
  if (!file.size) {
    return 'Файл пуст.';
  }
  if (file.size > maxBytes) {
    return 'Размер файла превышает 5 МБ.';
  }

  return '';
}

// uploadMedia — загружает на сервер медиатеку.
// Вход: file — выбранный файл.
// Результат: Promise — результат операции uploadMedia.
/** @param {File} file */
export async function uploadMedia(file) {
  const error = fileError(file);
  if (error) {
    throw new Error(error);
  }
  const body = new FormData();
  body.append('file', file);
  return asset(await auth.send(root, 201, body));
}

// removeMedia — удаляет медиатеку.
// Вход: id — ключ искомого объекта.
// Результат: результат операции removeMedia.
/** @param {string} id */
export function removeMedia(id) {
  return auth.send(path(id), 204, undefined, 'DELETE');
}
