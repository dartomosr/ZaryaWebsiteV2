import { AuthError } from '@zarya/auth';
import { apiBaseUrl, auth } from './api.js';

/** @template {{id:string,editVersion:number,status:string,published:unknown,draft:unknown}} T
 * @template D
 * @param {string} root
 * @param {(item:T)=>T} validate
 * @param {(draft:D)=>object} serialize
 */
export function contentApi(root, validate, serialize) {
  /** @typedef {{items:T[],page:number,pageSize:number,nextPage:number|null}} Page */
  /** @param {string} id */
  function path(id) {
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      id.length > 128 ||
      id === '.' ||
      id === '..'
    ) {
      throw new Error('Некорректный адрес записи.');
    }
    return root + '/' + encodeURIComponent(id);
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
  async function list(query, signal) {
    const response = await request(root + '?' + query, { signal });
    const page = /** @type {Page} */ (await response.json());
    if (
      page.page !== Number(new URLSearchParams(query).get('page')) ||
      !Number.isInteger(page.pageSize) ||
      page.pageSize < 1 ||
      page.pageSize > 50
    ) {
      throw new Error('Некорректная страница каталога.');
    }

    if (
      !Array.isArray(page.items) ||
      page.items.length > page.pageSize ||
      (page.nextPage !== null &&
        (!Number.isInteger(page.nextPage) || page.nextPage <= page.page))
    ) {
      throw new Error('Некорректная страница каталога.');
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
      throw new Error('Некорректная версия записи.');
    }
    return { item, tag };
  }
  /** @param {string} id @param {AbortSignal} [signal] */
  async function get(id, signal) {
    return detail(await request(path(id), { signal }), id);
  }
  /** @param {D} draft @param {Awaited<ReturnType<typeof get>>} [current] */
  async function save(draft, current) {
    const headers = new Headers({
      'X-CSRF-Token': await auth.getCsrfToken(),
      'Content-Type': 'application/json',
    });
    if (current) {
      headers.set('If-Match', current.tag);
    }
    const response = await request(
      current ? path(current.item.id) + '/draft' : root,
      {
        method: current ? 'PUT' : 'POST',
        headers,
        body: JSON.stringify(serialize(draft)),
      },
      current ? 200 : 201,
    );
    const result = await detail(response, current?.item.id);
    if (current && result.item.editVersion <= current.item.editVersion) {
      throw new Error('Сохранение не подтверждено.');
    }
    return result;
  }

  /** @param {Awaited<ReturnType<typeof get>>} current */
  async function publish(current) {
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
  return { list, get, save, publish, path };
}
