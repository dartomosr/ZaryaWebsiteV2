import { AuthError } from '@zarya/auth';
import { apiBaseUrl, auth } from '../../../shared/api.js';

export const statuses = {
  draft: 'Черновик',
  published: 'Опубликована',
  unpublished: 'Снята с публикации',
  scheduled: 'Запланирована',
  trashed: 'В корзине',
};
/** @typedef {{title:string,summary:string,bodyMarkdown:string,coverMediaId:string|null,coverAlt:string,coverCaption:string}} Fields */
/** @typedef {{id:string,status:keyof typeof statuses,draft:Partial<Fields>|null,published:(Omit<Fields,'coverMediaId'|'coverAlt'|'coverCaption'> & {coverUrl:string|null,coverAlt?:string,coverCaption?:string,publishedAt:string})|null,editVersion:number,scheduledAt:string|null,commentsEnabled:boolean}} News */
/** @typedef {{items:News[],page:number,pageSize:number,nextPage:number|null}} Page */
const root = 'cms/news';
/** @param {string} id */
function path(id) {
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    id.length > 128 ||
    id === '.' ||
    id === '..'
  ) {
    throw new Error('Некорректный адрес новости.');
  }
  return root + '/' + encodeURIComponent(id);
}
/** @param {News} item */
function validate(item) {
  path(item.id);
  const { draft, published, status, editVersion } = item;
  const invalidDataMessage = 'Некорректные данные новости.';
  if (
    !Object.hasOwn(statuses, status) ||
    !Number.isSafeInteger(editVersion) ||
    editVersion < 1 ||
    typeof item.commentsEnabled !== 'boolean' ||
    (item.scheduledAt !== null &&
      !Number.isFinite(Date.parse(item.scheduledAt)))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    draft !== null &&
    (!draft ||
      typeof draft !== 'object' ||
      Array.isArray(draft) ||
      (draft.coverMediaId != null && typeof draft.coverMediaId !== 'string'))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    published !== null &&
    (!published ||
      typeof published.title !== 'string' ||
      typeof published.bodyMarkdown !== 'string' ||
      typeof published.summary !== 'string' ||
      !Number.isFinite(Date.parse(published.publishedAt)) ||
      (published.coverUrl !== null && typeof published.coverUrl !== 'string'))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    [draft, published].some((value) => {
      if (!value) {
        return false;
      }
      const fields = /** @type {const} */ ([
        'title',
        'summary',
        'bodyMarkdown',
        'coverAlt',
        'coverCaption',
      ]);
      return fields.some(
        (key) => key in value && typeof value[key] !== 'string',
      );
    })
  ) {
    throw new Error(invalidDataMessage);
  }
  return item;
}
/** @param {string} endpoint @param {RequestInit} options @param {number} [status] */
async function request(endpoint, options, status = 200) {
  const response = await fetch(new URL(endpoint, apiBaseUrl()), {
    ...options,
    cache: 'no-store',
    credentials: 'include',
    redirect: 'error',
  });
  if (response.status !== status) {
    const error = await response.json().catch(() => null);
    throw new AuthError(
      response.status,
      typeof error?.message === 'string'
        ? error.message
        : 'Не удалось выполнить запрос.',
    );
  }
  return response;
}
/** @param {string} query @param {AbortSignal} signal */
export async function listNews(query, signal) {
  const response = await request(root + '?' + query, { signal });
  const page = /** @type {Page} */ (await response.json());
  if (
    page.page !== Number(new URLSearchParams(query).get('page')) ||
    !Number.isInteger(page.pageSize) ||
    page.pageSize < 1 ||
    page.pageSize > 50
  ) {
    throw new Error('Некорректная страница новостей.');
  }

  if (
    !Array.isArray(page.items) ||
    page.items.length > page.pageSize ||
    (page.nextPage !== null &&
      (!Number.isInteger(page.nextPage) || page.nextPage <= page.page))
  ) {
    throw new Error('Некорректная страница новостей.');
  }
  page.items.forEach(validate);
  return page;
}
/** @param {Response} response @param {string} [id] */
async function detail(response, id) {
  const item = validate(await response.json());
  const tag = response.headers.get('ETag');
  if (
    (id && item.id !== id) ||
    tag !== JSON.stringify(String(item.editVersion))
  ) {
    throw new Error('Некорректная версия новости.');
  }
  return { item, tag };
}
/** @param {string} id @param {AbortSignal} [signal] */
export async function getNews(id, signal) {
  return detail(await request(path(id), { signal }), id);
}
/** @param {Partial<Fields>} draft @param {Awaited<ReturnType<typeof getNews>>} [current] */
export async function saveNews(draft, current) {
  const headers = new Headers({
    'X-CSRF-Token': await auth.getCsrfToken(),
    'Content-Type': 'application/json',
  });
  if (current) {
    headers.set('If-Match', current.tag);
  }
  const response = await request(
    current ? path(current.item.id) + '/draft' : root,
    { method: current ? 'PUT' : 'POST', headers, body: JSON.stringify(draft) },
    current ? 200 : 201,
  );
  return detail(response, current?.item.id);
}

/** @param {Awaited<ReturnType<typeof getNews>>} current */
export async function publishNews(current) {
  const { item, tag } = current;
  const headers = {
    'Content-Type': 'application/json',
    'X-CSRF-Token': await auth.getCsrfToken(),
    'If-Match': tag,
  };
  const response = await request(path(item.id) + '/publish', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'now', scheduledAt: null }),
  });
  const result = await detail(response, item.id);
  if (
    !result.item.published ||
    result.item.draft ||
    result.item.status !== 'published' ||
    result.item.editVersion <= item.editVersion
  ) {
    throw new Error('Публикация не подтверждена.');
  }
  return result;
}
