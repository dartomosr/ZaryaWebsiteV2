// Модуль cms-state.js — операции раздела mocks.
import { catalogQuery } from './cms-content.js';
import { http, HttpResponse } from 'msw/http';
import { fail } from './account-handlers.js';
import {
  forgetPlan,
  cancelDelivery,
  deliverPublications,
} from './publication-sync.js';

/** @typedef {import('./cms-store.js').State} State */
// stateHandlers — обслуживает запросы состояния.
// Вход: target — целевой объект; kind — разновидность объекта; access — доступные действия; denied — Denied; record — запись для клиента; detail — Detail.
// Результат: результат операции stateHandlers.
/** @template {{status:string, draft:unknown, published:unknown,editVersion:number}} T
 * @param {string} target
 * @param {'news'|'update'} kind
 * @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access
 * @param {(request:Request)=>Response|undefined} denied
 * @param {(state:State,id:string)=>T|null} record
 * @param {(item:T|null)=>Response} detail
 * @param {(id:string)=>import('./cms-store.js').Publication|undefined} original
 */
export function stateHandlers(
  target,
  kind,
  access,
  denied,
  record,
  detail,
  original,
) {
  /** @param {State} state @param {string} id */
  function history(state, id) {
    const rows =
      kind === 'news'
        ? state.revisions.filter((r) => r.article.id === id)
        : state.updateRevisions.filter((r) => r.update.id === id);
    const seed = original(id);
    return seed ? [...rows, seed] : rows;
  }
  /** @param {Request} request @param {string} id @param {string} [revisionId] */
  function read(request, id, revisionId) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const query = catalogQuery(request);
    if (!query) {
      return fail(400, 'Проверьте страницу.');
    }
    return access((state) => {
      if (!record(state, id)) {
        return fail(404, 'Материал не найден.');
      }
      const rows = history(state, id);
      const items = rows.map((row, index) => {
        const data = 'article' in row ? row.article : row.update;
        const previous = rows[index + 1];
        const before =
          previous &&
          ('article' in previous ? previous.article : previous.update);
        const fields = Object.entries(data)
          .filter(
            ([key, value]) =>
              !['editedAt', 'publishedAt', 'commentsEnabled', 'id'].includes(
                key,
              ) &&
              JSON.stringify(value) !==
                JSON.stringify(before && Reflect.get(before, key)),
          )
          .map(([key]) => key);
        return {
          id: String(row.editVersion),
          createdAt: data.editedAt ?? data.publishedAt,
          changedBy: 'CMS',
          changedFields: fields,
          isRestore: row.isRestore ?? false,
        };
      });
      if (revisionId) {
        const index = items.findIndex((item) => item.id === revisionId);
        const row = rows[index];
        if (!row) {
          return fail(404, 'Редакция не найдена.');
        }
        const data = 'article' in row ? row.article : row.update;
        const { title, summary, coverId } = data;
        const fields =
          'bodyMarkdown' in data
            ? {
                title,
                summary,
                bodyMarkdown: data.bodyMarkdown,
                coverAlt: data.coverAlt,
                coverCaption: data.coverCaption,
              }
            : {
                title,
                summary,
                version: data.version,
                releaseDate: data.releaseDate,
                sections: data.sections,
              };
        return HttpResponse.json({
          revision: items[index],
          content: { ...fields, coverMediaId: coverId },
        });
      }
      const { page, pageSize } = query;
      const end = page * pageSize;
      return HttpResponse.json({
        items: items.slice(end - pageSize, end),
        page,
        pageSize,
        nextPage: end < items.length ? page + 1 : null,
      });
    });
  }

  // change — применяет правку пользователя.
  // Вход: request — данные обрабатываемого запроса; id — ключ искомого объекта; action — выбранное действие.
  // Результат: Promise — результат операции change.
  /** @param {Request} request @param {string} id @param {'discard'|'unpublish'|'unschedule'|'trash'|'restore'|'comments'|'revision'|'purge'} action @param {string} [revisionId] */
  async function change(request, id, action, revisionId) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const tag = request.headers.get('If-Match');
    if (tag === null) {
      return fail(428, 'Требуется версия записи.');
    }
    if (!/^"[1-9]\d*"$/.test(tag)) {
      return fail(400, 'Некорректная версия.');
    }
    const key = kind + ':' + id;
    if (
      action === 'purge' &&
      (await request.json().catch(() => null))?.confirm !== true
    ) {
      return fail(400, 'Подтвердите удаление.');
    }
    const enabled =
      action === 'comments'
        ? (await request.json().catch(() => null))?.enabled
        : undefined;
    if (
      (action === 'unschedule' || action === 'trash') &&
      import.meta.env.VITE_SHARED_PUBLICATIONS
    ) {
      const planned = await access((state) => state.schedules[key]);
      if (planned && tag === JSON.stringify(String(planned.editVersion - 1))) {
        try {
          if (!(await cancelDelivery(key, planned.editVersion))) {
            return fail(409, 'Публикация уже выполнена. Обновите запись.');
          }
        } catch {
          return fail(
            503,
            'Не удалось подтвердить отмену расписания. Проверьте соединение.',
          );
        }
      }
    }
    const response = await access((state) => {
      const current = record(state, id);
      if (!current) {
        return fail(404, 'Материал не найден.');
      }
      if (tag !== JSON.stringify(String(current.editVersion))) {
        return fail(412, 'Версия записи изменилась.');
      }
      const old = state.materials[key];
      const editVersion = current.editVersion + 1;
      const meta = { ...(old ?? { kind, id, hidden: false }), editVersion };
      if (
        (current.status === 'trashed') !==
        (action === 'restore' || action === 'purge')
      ) {
        return fail(409, 'Проверьте состояние корзины.');
      }
      if (action === 'purge') {
        if (kind === 'news') {
          state.drafts = state.drafts.filter((row) => row.id !== id);
          state.revisions = state.revisions.filter(
            (row) => row.article.id !== id,
          );
        } else {
          state.updateDrafts = state.updateDrafts.filter(
            (row) => row.id !== id,
          );
          state.updateRevisions = state.updateRevisions.filter(
            (row) => row.update.id !== id,
          );
        }
        state.materials[key] = {
          id,
          kind,
          hidden: true,
          deleted: true,
          editVersion,
        };
        return new HttpResponse(null, { status: 204 });
      }
      if (action === 'trash') {
        delete state.schedules[key];
        state.materials[key] = {
          ...meta,
          hidden: true,
          trashed: true,
          snapshot: undefined,
        };
        return detail(record(state, id));
      }
      if (action === 'restore' || action === 'revision') {
        if (current.status === 'scheduled') {
          return fail(409, 'Сначала отмените расписание.');
        }
        const rows = history(state, id);
        const row =
          action === 'restore'
            ? rows[0]
            : rows.find((r) => String(r.editVersion) === revisionId);
        if (action === 'revision' && !row) {
          return fail(404, 'Редакция не найдена.');
        }
        if (row && (action === 'revision' || !current.draft)) {
          const data = 'article' in row ? row.article : row.update;
          const { title, summary, coverId } = data;
          const common = { title, summary, coverMediaId: coverId };
          const saved = { id, editVersion, images: row.images };
          if ('bodyMarkdown' in data) {
            state.drafts = state.drafts.filter((r) => r.id !== id);
            state.drafts.unshift({
              ...saved,
              draft: {
                ...common,
                bodyMarkdown: data.bodyMarkdown,
                ...(data.coverAlt && { coverAlt: data.coverAlt }),
                ...(data.coverCaption && { coverCaption: data.coverCaption }),
              },
            });
          } else {
            state.updateDrafts = state.updateDrafts.filter((r) => r.id !== id);
            state.updateDrafts.unshift({
              ...saved,
              draft: {
                ...common,
                version: data.version,
                releaseDate: data.releaseDate,
                sections: data.sections,
              },
            });
          }
        }
        state.materials[key] = {
          ...meta,
          trashed: false,
          restored: action === 'restore' || meta.restored,
          fromHistory: action === 'revision' || meta.fromHistory,
        };
        return detail(record(state, id));
      }
      if (action === 'comments') {
        if (typeof enabled !== 'boolean' || current.status === 'scheduled') {
          return fail(409, 'Проверьте настройку и расписание.');
        }
        const row = history(state, id)[0];
        if (row && !meta.hidden) {
          const common = { images: row.images, editVersion };
          meta.snapshot =
            'article' in row
              ? {
                  ...common,
                  article: { ...row.article, commentsEnabled: enabled },
                }
              : {
                  ...common,
                  update: { ...row.update, commentsEnabled: enabled },
                };
        }
        state.materials[key] = { ...meta, commentsEnabled: enabled };
        return detail(record(state, id));
      }
      if (action === 'unschedule') {
        const drafts = kind === 'news' ? state.drafts : state.updateDrafts;
        const draft = drafts.find((row) => row.id === id);
        if (current.status !== 'scheduled' || !draft) {
          return fail(409, 'Публикация не запланирована.');
        }
        delete state.schedules[key];
        draft.editVersion += 1;
        return detail(record(state, id));
      }
      if (current.status !== 'published' || !current.published) {
        return fail(409, 'Материал не опубликован.');
      }
      if (action === 'discard') {
        if (!current.draft) {
          return fail(409, 'Нет сохранённых правок.');
        }
        if (kind === 'news') {
          state.drafts = state.drafts.filter((row) => row.id !== id);
        } else {
          state.updateDrafts = state.updateDrafts.filter(
            (row) => row.id !== id,
          );
        }
      }
      // Статус меняет версию записи, но не создаёт содержательную редакцию.
      state.materials[key] = {
        ...meta,
        fromHistory: action === 'discard' ? false : meta.fromHistory,
        hidden: action === 'unpublish',
      };
      return detail(record(state, id));
    }, true);
    if (response.ok && (action === 'unschedule' || action === 'trash')) {
      forgetPlan(key);
    }
    if (
      response.ok &&
      ['unpublish', 'trash', 'comments', 'purge'].includes(action)
    ) {
      await deliverPublications(access, key);
    }
    return response;
  }
  return [
    http.get(target + '/revisions', ({ request, params }) =>
      read(request, String(params.id)),
    ),
    http.get(target + '/revisions/:revision', ({ request, params }) =>
      read(request, String(params.id), String(params.revision)),
    ),
    http.post(target + '/revisions/:revision/restore', ({ request, params }) =>
      change(request, String(params.id), 'revision', String(params.revision)),
    ),
    http.delete(target, ({ request, params }) =>
      change(request, String(params.id), 'trash'),
    ),
    http.post(target + '/permanent-delete', ({ request, params }) =>
      change(request, String(params.id), 'purge'),
    ),
    http.post(target + '/restore', ({ request, params }) =>
      change(request, String(params.id), 'restore'),
    ),
    http.patch(target + '/comments-settings', ({ request, params }) =>
      change(request, String(params.id), 'comments'),
    ),
    http.post(target + '/unschedule', ({ request, params }) =>
      change(request, String(params.id), 'unschedule'),
    ),
    http.post(target + '/unpublish', ({ request, params }) =>
      change(request, String(params.id), 'unpublish'),
    ),
    http.delete(target + '/draft', ({ request, params }) =>
      change(request, String(params.id), 'discard'),
    ),
  ];
}
