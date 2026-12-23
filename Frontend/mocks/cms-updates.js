// Модуль cms-updates.js — операции раздела mocks.
import { stateHandlers } from './cms-state.js';
import { http, HttpResponse } from 'msw/http';
import { fail } from './account-handlers.js';
import {
  commitPublication,
  publicationTime,
  planPublication,
} from './cms-store.js';
import { images, catalogQuery, publicationDate } from './cms-content.js';
import { deliverPublications } from './publication-sync.js';
import { publicUpdate, updateSamples, publishedUpdate } from './updates.js';

// valid — проверяет допустимость переданных данных.
// Вход: draft — редактируемая версия.
// Результат: результат операции valid.
/** @typedef {{version?:string,title?:string,summary?:string,releaseDate?:string|null,coverMediaId?:string|null,sections?:Record<string,string>}} Draft */
/** @typedef {{id:string,draft:Draft,images:string[],editVersion:number}} Saved */
/** @typedef {import('./cms-store.js').State} State */

/** @param {Draft} draft */
function valid(draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    return false;
  }
  const limits = { version: 80, title: 200, summary: 1000 };
  return Object.entries(draft).every(([key, value]) => {
    if (key === 'sections') {
      return (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.entries(value).every(
          ([name, text]) =>
            ['newFeatures', 'changes', 'fixes', 'balance'].includes(name) &&
            typeof text === 'string' &&
            text.length <= 30000,
        )
      );
    }
    if (key === 'coverMediaId') {
      return value === null || (typeof value === 'string' && value.length > 0);
    }
    if (key === 'releaseDate') {
      return (
        value === null ||
        (typeof value === 'string' &&
          /^\d{4}-\d\d-\d\d$/.test(value) &&
          Number.isFinite(Date.parse(value)) &&
          new Date(value).toISOString().slice(0, 10) === value)
      );
    }
    return (
      Object.hasOwn(limits, key) &&
      typeof value === 'string' &&
      value.length <= limits[/** @type {keyof typeof limits} */ (key)]
    );
  });
}

// cmsUpdateHandlers — имитирует редактирование выпусков.
// Вход: baseUrl — Base Url; access — доступные действия; denied — Denied; media — медиатеку.
// Результат: результат операции cmsUpdateHandlers.
/** @param {string} baseUrl @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access @param {(request:Request)=>Response|undefined} denied @param {Set<string>} media */
export function cmsUpdateHandlers(baseUrl, access, denied, media) {
  const root = new URL('cms/updates', baseUrl).href;
  const target = root + '/:id';
  const published = new Map(
    updateSamples(baseUrl)
      .map(publishedUpdate)
      .map((item) => [item.id, item]),
  );
  // record — проверяет структуру полученного объекта.
  // Вход: state — текущее состояние; id — ключ искомого объекта.
  // Результат: объект с полями id, status, draft, published, scheduledAt, editVersion, commentsEnabled.
  /** @param {State} state @param {string} id */
  function record(state, id) {
    const material = state.materials['update:' + id];
    if (material?.deleted) {
      return null;
    }
    const saved = state.updateDrafts.find((row) => row.id === id);
    const revision = state.updateRevisions.find((row) => row.update.id === id);
    const source = revision
      ? publicUpdate(revision.update, baseUrl)
      : (published.get(id) ?? null);
    if (!saved && !source) {
      return null;
    }
    const scheduled = state.schedules['update:' + id];
    let status = source ? 'published' : 'draft';
    if (material?.hidden) {
      status = material.restored ? 'draft' : 'unpublished';
      if (material.trashed) {
        status = 'trashed';
      }
    }
    if (scheduled) {
      status = 'scheduled';
    }
    return {
      id,
      status,
      draft: saved?.draft ?? null,
      published: source
        ? {
            ...source,
            commentsEnabled:
              material?.commentsEnabled ?? source.commentsEnabled,
          }
        : null,
      scheduledAt: scheduled ? publicationTime(scheduled) : null,
      editVersion: Math.max(
        saved?.editVersion ?? 0,
        material?.editVersion ?? 0,
        revision?.editVersion ?? 1,
      ),
      commentsEnabled:
        material?.commentsEnabled ?? source?.commentsEnabled ?? true,
    };
  }
  // detail — формирует подробное описание элемента.
  // Вход: item — текущая запись; status — состояние или код ответа.
  // Результат: результат операции detail.
  /** @param {ReturnType<typeof record>} item @param {number} [status] */
  function detail(item, status = 200) {
    if (!item) {
      return fail(404, 'Обновление не найдено.');
    }
    return HttpResponse.json(item, {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ETag: JSON.stringify(String(item.editVersion)),
      },
    });
  }
  // save — сохраняет внесённые изменения.
  // Вход: request — данные обрабатываемого запроса; id — ключ искомого объекта; publish — Publish.
  // Результат: Promise — результат операции save.
  /** @param {Request} request @param {string} [id] */
  async function save(request, id, publish = false) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const tag = request.headers.get('If-Match');
    if (id && tag === null) {
      return fail(428, 'Требуется версия записи.');
    }
    if (id && !/^"[1-9]\d*"$/.test(tag ?? '')) {
      return fail(400, 'Некорректная версия.');
    }
    const body = await request.json().catch(() => null);
    const when = publish ? publicationDate(body) : null;
    if (when === undefined) {
      return fail(400, 'Проверьте режим и время публикации.');
    }
    const response = await access((state) => {
      const current = id ? record(state, id) : null;
      if (id && !current) {
        return fail(404, 'Обновление не найдено.');
      }
      if (current && tag !== JSON.stringify(String(current.editVersion))) {
        return fail(412, 'Версия записи изменилась.');
      }
      if (current?.status === 'trashed') {
        return fail(409, 'Сначала восстановите материал.');
      }
      if (current?.status === 'scheduled') {
        return fail(409, 'Сначала отмените расписание.');
      }
      if (when && current?.published) {
        return fail(409, 'Запланировать можно только первую публикацию.');
      }
      if (when && Date.parse(when) <= Date.now()) {
        return fail(422, 'Выберите время в будущем.');
      }
      /** @type {Draft|null|undefined} */
      const draft = publish ? current?.draft : body;
      if (publish && !draft) {
        return fail(409, 'Нет черновика для публикации.');
      }
      if (!draft || !valid(draft)) {
        return fail(422, 'Проверьте поля обновления.');
      }
      const ids = new Set(draft.coverMediaId ? [draft.coverMediaId] : []);
      for (const bodyMarkdown of Object.values(draft.sections ?? {})) {
        const refs = images({ bodyMarkdown }, baseUrl, publish);
        if (!refs) {
          return fail(422, 'Используйте изображения из медиатеки.');
        }
        for (const ref of refs) {
          ids.add(ref);
        }
      }
      for (const key of ids) {
        if (!media.has(key) && !state.uploads.some((file) => file.id === key)) {
          return fail(422, 'Изображение отсутствует в медиатеке.');
        }
      }
      const key = id ?? crypto.randomUUID();
      if (publish && current) {
        const { version, title, summary, releaseDate, coverMediaId } = draft;
        const sections = Object.fromEntries(
          Object.entries(draft.sections ?? {}).filter(([, text]) =>
            text.trim(),
          ),
        );
        if (
          !version?.trim() ||
          !title?.trim() ||
          !summary?.trim() ||
          !Object.keys(sections).length
        ) {
          return fail(
            422,
            'Укажите версию, название, описание и заполните хотя бы один раздел.',
          );
        }
        const now = when ?? new Date().toISOString();
        const row = {
          update: {
            id: key,
            version,
            title,
            summary,
            sections,
            releaseDate: releaseDate ?? null,
            coverId: coverMediaId ?? null,
            publishedAt: current.published?.publishedAt ?? now,
            editedAt: current.published ? now : null,
            commentsEnabled: current.commentsEnabled,
          },
          images: [...ids],
          editVersion: current.editVersion + 1,
        };
        if (when) {
          if (!planPublication(state, row)) {
            return fail(409, 'Черновик не найден.');
          }
        } else {
          commitPublication(state, row);
        }
        return detail(record(state, key));
      }
      state.updateDrafts = state.updateDrafts.filter((row) => row.id !== key);
      state.updateDrafts.unshift({
        id: key,
        draft,
        images: [...ids],
        editVersion: (current?.editVersion ?? 0) + 1,
      });
      return detail(record(state, key), id ? 200 : 201);
    }, true);
    if (publish && response.ok) {
      await deliverPublications(access, 'update:' + id);
    }
    return response;
  }
  return [
    ...stateHandlers(target, 'update', access, denied, record, detail, (id) => {
      const a = published.get(id);
      if (!a) {
        return;
      }
      const { coverUrl, ...fields } = a;
      const coverId = coverUrl?.split('/').pop() ?? null;
      return {
        update: {
          ...fields,
          sections: /** @type {Record<string,string>} */ (fields.sections),
          coverId,
        },
        images: coverId ? [coverId] : [],
        editVersion: 1,
      };
    }),
    http.get(root, ({ request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const params = catalogQuery(request);
      if (!params) {
        return fail(400, 'Проверьте параметры списка.');
      }
      const { page, pageSize, status } = params;
      return access((state) => {
        const keys = new Set([
          ...state.updateDrafts.map((row) => row.id),
          ...state.updateRevisions.map((row) => row.update.id),
          ...published.keys(),
        ]);
        const rows = [...keys]
          .map((id) => record(state, id))
          .filter((item) =>
            status === 'all'
              ? item && item.status !== 'trashed'
              : item?.status === status,
          );
        const end = page * pageSize;
        const items = rows.slice(end - pageSize, end);
        const version = [
          ...Object.values(state.materials).filter(
            (row) => row.kind === 'update',
          ),
          ...state.updateDrafts,
          ...state.updateRevisions,
        ].reduce((sum, row) => sum + row.editVersion, 1);
        return HttpResponse.json(
          {
            items,
            page,
            pageSize,
            nextPage: end < rows.length ? page + 1 : null,
          },
          {
            headers: {
              'Cache-Control': 'no-store',
              ETag: JSON.stringify(String(version)),
            },
          },
        );
      });
    }),
    http.get(
      target,
      ({ request, params }) =>
        denied(request) ??
        access((state) => detail(record(state, String(params.id)))),
    ),
    http.post(target + '/publish', ({ request, params }) =>
      save(request, String(params.id), true),
    ),
    http.post(root, ({ request }) => save(request)),
    http.put(target + '/draft', ({ request, params }) =>
      save(request, String(params.id)),
    ),
  ];
}
