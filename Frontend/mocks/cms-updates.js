import { http, HttpResponse } from 'msw/http';
import { fail } from './account-handlers.js';
import { images, catalogQuery } from './cms-content.js';
import { updateSamples, publishedUpdate } from './updates.js';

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

/** @param {string} baseUrl @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access @param {(request:Request)=>Response|undefined} denied @param {Set<string>} media */
export function cmsUpdateHandlers(baseUrl, access, denied, media) {
  const root = new URL('cms/updates', baseUrl).href;
  const target = root + '/:id';
  const published = new Map(
    updateSamples(baseUrl)
      .map(publishedUpdate)
      .map((item) => [item.id, item]),
  );
  /** @param {State} state @param {string} id */
  function record(state, id) {
    const saved = state.updateDrafts.find((row) => row.id === id);
    const source = published.get(id) ?? null;
    if (!saved && !source) {
      return null;
    }
    return {
      id,
      status: source ? 'published' : 'draft',
      draft: saved?.draft ?? null,
      published: source,
      scheduledAt: null,
      editVersion: saved?.editVersion ?? 1,
      commentsEnabled: source?.commentsEnabled ?? true,
    };
  }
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
  /** @param {Request} request @param {string} [id] */
  async function save(request, id) {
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
    const draft = /** @type {Draft} */ (await request.json().catch(() => null));
    if (!valid(draft)) {
      return fail(422, 'Проверьте поля обновления.');
    }
    const ids = new Set(draft.coverMediaId ? [draft.coverMediaId] : []);
    for (const bodyMarkdown of Object.values(draft.sections ?? {})) {
      for (const image of images({ bodyMarkdown }, baseUrl) ?? []) {
        ids.add(image);
      }
    }
    return access((state) => {
      const current = id ? record(state, id) : null;
      if (id && !current) {
        return fail(404, 'Обновление не найдено.');
      }
      if (current && tag !== JSON.stringify(String(current.editVersion))) {
        return fail(412, 'Версия записи изменилась.');
      }
      for (const key of ids) {
        if (!media.has(key) && !state.uploads.some((file) => file.id === key)) {
          return fail(422, 'Изображение отсутствует в медиатеке.');
        }
      }
      const key = id ?? crypto.randomUUID();
      state.updateDrafts = state.updateDrafts.filter((row) => row.id !== key);
      state.updateDrafts.unshift({
        id: key,
        draft,
        images: [...ids],
        editVersion: (current?.editVersion ?? 0) + 1,
      });
      return detail(record(state, key), id ? 200 : 201);
    }, true);
  }
  return [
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
          ...published.keys(),
        ]);
        const rows = [...keys]
          .map((id) => record(state, id))
          .filter((item) => status === 'all' || item?.status === status);
        const end = page * pageSize;
        const items = rows.slice(end - pageSize, end);
        const version = state.updateDrafts.reduce(
          (sum, row) => sum + row.editVersion,
          1,
        );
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
    http.post(root, ({ request }) => save(request)),
    http.put(target + '/draft', ({ request, params }) =>
      save(request, String(params.id)),
    ),
  ];
}
