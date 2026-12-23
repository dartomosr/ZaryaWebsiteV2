// Модуль contentApi.js — создаёт клиент редакционных операций.
import { AuthError } from '@zarya/auth';
import { apiBaseUrl, auth } from './api.js';

// contentApi — создаёт клиент редакционных операций.
// Вход: root — корневой каталог или узел; validate — Validate; serialize — Serialize.
// Результат: объект с полями list, get, save, publish, path, changeState, schedule.
/** @template {{id:string,editVersion:number,status:string,scheduledAt:string|null,published:unknown,draft:unknown}} T
 * @template D
 * @param {string} root
 * @param {(item:T)=>T} validate
 * @param {(draft:D)=>object} serialize
 */
export function contentApi(root, validate, serialize) {
  /** @type {Record<string, string>} */
  const errorMessages = {
    sql_storage_required: 'Хранилище новостей не настроено на сервере.',
    content_too_long: 'Текст новости превышает допустимую длину.',
    cover_media_not_found:
      'Обложка не найдена в медиатеке. Выберите её заново.',
    news_not_found:
      'Новость не найдена. Обновите страницу и повторите попытку.',
    edit_version_stale:
      'Новость изменилась в другой вкладке. Обновите страницу.',
    news_trashed:
      'Новость находится в корзине. Восстановите её перед сохранением.',
    draft_incomplete:
      'Заполните заголовок, анонс и текст новости перед публикацией.',
    database_operation_failed:
      'Серверу не удалось сохранить новость. Попробуйте позже.',
  };
  // path — составляет путь к записи.
  // Вход: id — ключ искомого объекта.
  // Результат: результат операции path.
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
  // request — запрашивает ресурс по указанному пути.
  // Вход: endpoint — Endpoint; options — настройки обработки; status — состояние или код ответа.
  // Результат: Promise — результат операции request.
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
      const code = typeof error?.code === 'string' ? error.code : null;
      throw new AuthError(
        response.status,
        typeof error?.message === 'string'
          ? error.message
          : (code && errorMessages[code]) ||
              (code ? `Ошибка API: ${code}.` : 'Не удалось выполнить запрос.'),
      );
    }
    return response;
  }
  // list — загружает список с заданными ограничениями.
  // Вход: query — Query; signal — сигнал отмены загрузки.
  // Результат: Promise — результат операции list.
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
  // detail — формирует подробное описание элемента.
  // Вход: response — полученный ответ; id — ключ искомого объекта.
  // Результат: Promise — объект с полями item, tag.
  /** @param {Response} response @param {string} [id] */
  async function detail(response, id) {
    const item = validate(await response.json());
    const tag = response.headers.get('ETag');
    if ((item.status === 'scheduled') !== (item.scheduledAt !== null)) {
      throw new Error('Некорректное расписание публикации.');
    }
    if (
      (id && item.id !== id) ||
      tag !== JSON.stringify(String(item.editVersion))
    ) {
      throw new Error('Некорректная версия записи.');
    }
    return { item, tag };
  }
  // get — читает запись из текущего источника.
  // Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
  // Результат: Promise — результат операции get.
  /** @param {string} id @param {AbortSignal} [signal] */
  async function get(id, signal) {
    return detail(await request(path(id), { signal }), id);
  }
  // save — сохраняет внесённые изменения.
  // Вход: draft — редактируемая версия; current — Current.
  // Результат: Promise — результат операции save.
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

  // publish — выпускает подготовленную редакцию.
  // Вход: current — Current.
  // Результат: Promise — результат операции publish.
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
  // changeState — выполняет переход материала между состояниями.
  // Вход: current — Current; action — выбранное действие.
  // Результат: Promise — результат операции changeState.
  /** @param {Awaited<ReturnType<typeof get>>} current @param {'discard'|'unpublish'} action */
  async function changeState(current, action) {
    const { item, tag } = current;
    const discard = action === 'discard';
    const headers = {
      'X-CSRF-Token': await auth.getCsrfToken(),
      'If-Match': tag,
    };
    const endpoint = path(item.id) + (discard ? '/draft' : '/unpublish');
    let result;
    try {
      const response = await request(endpoint, {
        method: discard ? 'DELETE' : 'POST',
        headers,
      });
      result = await detail(response, item.id);
    } catch (error) {
      if (error instanceof AuthError && error.status < 500) {
        throw error;
      }
      // После потери ответа проверяем состояние без повторного изменения.
      result = await get(item.id);
      if (result.tag === tag) {
        throw error;
      }
    }
    const expected = discard ? 'published' : 'unpublished';
    if (
      result.item.editVersion !== item.editVersion + 1 ||
      result.item.status !== expected ||
      !result.item.published ||
      (discard && result.item.draft)
    ) {
      throw new AuthError(412, 'Версия записи изменилась.');
    }
    return result;
  }
  // schedule — назначает или отменяет дату выпуска.
  // Вход: current — Current; scheduledAt — момент публикации.
  // Результат: Promise — результат операции schedule.
  /** @param {Awaited<ReturnType<typeof get>>} current @param {string|null} scheduledAt */
  async function schedule(current, scheduledAt) {
    const { item, tag } = current;
    const headers = new Headers({
      'X-CSRF-Token': await auth.getCsrfToken(),
      'If-Match': tag,
    });
    const endpoint =
      path(item.id) + (scheduledAt === null ? '/unschedule' : '/publish');
    let body;
    if (scheduledAt !== null) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify({ mode: 'schedule', scheduledAt });
    }
    let result;
    try {
      result = await detail(
        await request(endpoint, { method: 'POST', headers, body }),
        item.id,
      );
    } catch (error) {
      if (error instanceof AuthError && error.status < 500) {
        throw error;
      }
      result = await get(item.id);
      if (result.tag === tag) {
        throw error;
      }
    }
    const expected = scheduledAt === null ? 'draft' : 'scheduled';
    const actual = result.item;
    const sameTime =
      scheduledAt === null
        ? actual.scheduledAt === null
        : actual.scheduledAt !== null &&
          Date.parse(actual.scheduledAt) === Date.parse(scheduledAt);
    if (
      actual.editVersion !== item.editVersion + 1 ||
      actual.status !== expected ||
      !sameTime ||
      !actual.draft ||
      actual.published
    ) {
      throw new AuthError(
        412,
        'Расписание изменилось. Откройте запись заново.',
      );
    }
    return result;
  }
  return { list, get, save, publish, path, changeState, schedule };
}
