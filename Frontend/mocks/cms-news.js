// Модуль cms-news.js — операции раздела mocks.
import { stateHandlers } from './cms-state.js';
import { http, HttpResponse } from 'msw/http';
import {
  commitPublication,
  publicationTime,
  planPublication,
} from './cms-store.js';
import { images, catalogQuery, publicationDate } from './cms-content.js';
import { fail, ok } from './account-handlers.js';
import { deliverPublications } from './publication-sync.js';
import { newsArticles } from './news-fixtures.js';

// valid — проверяет допустимость переданных данных.
// Вход: draft — редактируемая версия.
// Результат: результат операции valid.
/** @typedef {{title?:string,summary?:string,bodyMarkdown?:string,coverMediaId?:string|null,coverAlt?:string,coverCaption?:string}} Draft */
/** @typedef {import('./cms-store.js').State} State */

/** @param {Draft} draft */
function valid(draft) {
  const limits = { title: 200, summary: 1000, bodyMarkdown: 100000 };
  return (
    draft &&
    typeof draft === 'object' &&
    !Array.isArray(draft) &&
    Object.entries(draft).every(([key, value]) => {
      if (key === 'coverMediaId' && value === null) {
        return true;
      }
      if (typeof value !== 'string') {
        return false;
      }
      if (Object.hasOwn(limits, key)) {
        return value.length <= limits[/** @type {keyof typeof limits} */ (key)];
      }
      return (
        ['coverMediaId', 'coverAlt', 'coverCaption'].includes(key) &&
        value.length > 0
      );
    })
  );
}

// cmsNewsHandlers — имитирует редактирование новостей.
// Вход: baseUrl — Base Url; access — доступные действия; denied — Denied; media — медиатеку.
// Результат: результат операции cmsNewsHandlers.
/** @param {string} baseUrl @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access @param {(request:Request)=>Response|undefined} denied @param {Set<string>} media */
export function cmsNewsHandlers(baseUrl, access, denied, media) {
  const root = new URL('cms/news', baseUrl).href;
  const target = root + '/:id';
  const published = new Map(
    newsArticles.map((article) => [article.id, article]),
  );
  // record — проверяет структуру полученного объекта.
  // Вход: state — текущее состояние; id — ключ искомого объекта.
  // Результат: объект с полями id, status, draft, published, scheduledAt, editVersion, commentsEnabled.
  /** @param {State} state @param {string} id */
  function record(state, id) {
    const material = state.materials['news:' + id];
    if (material?.deleted) {
      return null;
    }
    const saved = state.drafts.find((row) => row.id === id);
    const revision = state.revisions.find((row) => row.article.id === id);
    const source = revision?.article ?? published.get(id);
    let article = null;
    if (source) {
      const { coverId, ...content } = source;
      article = {
        ...content,
        coverUrl: coverId ? new URL('images/' + coverId, baseUrl).href : null,
        editedAt: revision?.article.editedAt ?? null,
        commentsEnabled:
          material?.commentsEnabled ??
          revision?.article.commentsEnabled ??
          true,
      };
    }
    if (!saved && !article) {
      return null;
    }
    const scheduled = state.schedules['news:' + id];
    let status = article ? 'published' : 'draft';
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
      published: article ?? null,
      scheduledAt: scheduled ? publicationTime(scheduled) : null,
      editVersion: Math.max(
        saved?.editVersion ?? 0,
        material?.editVersion ?? 0,
        revision?.editVersion ?? 1,
      ),
      commentsEnabled:
        material?.commentsEnabled ?? revision?.article.commentsEnabled ?? true,
    };
  }
  // detail — формирует подробное описание элемента.
  // Вход: item — текущая запись; status — состояние или код ответа.
  // Результат: результат операции detail.
  /** @param {ReturnType<typeof record>} item @param {number} [status] */
  function detail(item, status = 200) {
    if (!item) {
      return fail(404, 'Новость не найдена.');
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
      return fail(428, 'Требуется версия новости.');
    }
    if (id && !/^"[1-9]\d*"$/.test(tag ?? '')) {
      return fail(400, 'Некорректная версия.');
    }
    const body = await request.json().catch(() => null);
    const when = publish ? publicationDate(body) : null;
    if (when === undefined) {
      return fail(400, 'Проверьте режим и время публикации.');
    }
    if (!publish && !valid(body)) {
      return fail(422, 'Проверьте поля новости.');
    }
    const response = await access((state) => {
      const current = id ? record(state, id) : null;
      if (id && !current) {
        return fail(404, 'Новость не найдена.');
      }
      if (current && tag !== JSON.stringify(String(current.editVersion))) {
        return fail(412, 'Версия новости изменилась.');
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
      /** @type {Draft|undefined} */
      const draft = publish ? current?.draft : body;
      if (!draft) {
        return fail(409, 'Нет черновика для публикации.');
      }
      const ids = images(draft, baseUrl, publish);
      if (
        !ids ||
        ids.some(
          (key) =>
            !media.has(key) && !state.uploads.some((file) => file.id === key),
        )
      ) {
        return fail(422, 'Изображение отсутствует в медиатеке.');
      }
      const key = id ?? crypto.randomUUID();
      if (publish && current) {
        const {
          title,
          summary,
          bodyMarkdown,
          coverMediaId,
          coverAlt,
          coverCaption,
        } = draft;
        if (
          !valid(draft) ||
          !title?.trim() ||
          !summary?.trim() ||
          !bodyMarkdown?.trim() ||
          (coverAlt !== undefined && !coverAlt.trim()) ||
          (coverCaption !== undefined && !coverCaption.trim())
        ) {
          return fail(422, 'Проверьте заголовок, анонс, текст и подписи.');
        }
        const now = when ?? new Date().toISOString();
        const article = {
          id: key,
          title,
          summary,
          bodyMarkdown,
          coverId: coverMediaId ?? null,
          ...(coverMediaId && coverAlt && { coverAlt }),
          ...(coverMediaId && coverCaption && { coverCaption }),
          commentsEnabled: current.commentsEnabled,
          publishedAt: current.published?.publishedAt ?? now,
          editedAt: current.published ? now : null,
        };
        const row = {
          article,
          images: ids,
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
      state.drafts = state.drafts.filter((item) => item.id !== key);
      state.drafts.unshift({
        id: key,
        draft,
        images: ids,
        editVersion: (current?.editVersion ?? 0) + 1,
      });
      return detail(record(state, key), id ? 200 : 201);
    }, true);
    if (publish && response.ok) {
      await deliverPublications(access, 'news:' + id);
    }
    return response;
  }
  return [
    ...stateHandlers(target, 'news', access, denied, record, detail, (id) => {
      const a = published.get(id);
      if (!a) {
        return;
      }
      return {
        article: { ...a, coverId: a.coverId ?? null, editedAt: null },
        images: images({ ...a, coverMediaId: a.coverId }, baseUrl) ?? [],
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
          ...state.drafts.map((row) => row.id),
          ...state.revisions.map((row) => row.article.id),
          ...published.keys(),
        ]);
        const items = [...keys]
          .map((id) => record(state, id))
          .filter((item) =>
            status === 'all'
              ? item && item.status !== 'trashed'
              : item?.status === status,
          );
        const end = page * pageSize;
        return ok({
          items: items.slice(end - pageSize, end),
          page,
          pageSize,
          nextPage: end < items.length ? page + 1 : null,
        });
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
