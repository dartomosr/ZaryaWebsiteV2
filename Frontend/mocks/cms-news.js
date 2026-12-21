import { http, HttpResponse } from 'msw/http';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { fail, ok } from './account-handlers.js';
import { deliverNews } from './publication-sync.js';
import { newsArticles } from './news-fixtures.js';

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

/** @param {Draft} draft @param {string} baseUrl */
function images(draft, baseUrl, strict = false) {
  const ids = new Set(draft.coverMediaId ? [draft.coverMediaId] : []);
  const definitions = new Map();
  /** @type {(import('mdast').Image|import('mdast').ImageReference)[]} */
  const refs = [];
  /** @param {import('mdast').Root|import('mdast').RootContent} node */
  function visit(node) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
    if (node.type === 'image' || node.type === 'imageReference') {
      refs.push(node);
    }
    if ('children' in node) {
      node.children.forEach(visit);
    }
  }
  visit(fromMarkdown(draft.bodyMarkdown ?? ''));
  for (const node of refs) {
    const src =
      node.type === 'image' ? node.url : definitions.get(node.identifier);
    if (!src && strict) {
      return null;
    }
    if (!src) {
      continue;
    }
    try {
      const url = new URL(src, baseUrl);
      const match = /^\/api\/images\/([^/]+)$/.exec(url.pathname);
      if (
        match &&
        url.origin === new URL(baseUrl).origin &&
        !url.search &&
        !url.hash &&
        !url.username &&
        !url.password
      ) {
        ids.add(decodeURIComponent(match[1]));
      } else if (strict) {
        return null;
      }
    } catch {
      if (strict) {
        return null;
      }
      continue;
    }
  }
  return [...ids];
}

/** @param {string} baseUrl @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access @param {(request:Request)=>Response|undefined} denied @param {Set<string>} media */
export function cmsNewsHandlers(baseUrl, access, denied, media) {
  const root = new URL('cms/news', baseUrl).href;
  const target = root + '/:id';
  const published = new Map(
    newsArticles.map((article) => [article.id, article]),
  );
  /** @param {State} state @param {string} id */
  function record(state, id) {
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
        commentsEnabled: true,
      };
    }
    if (!saved && !article) {
      return null;
    }
    return {
      id,
      status: article ? 'published' : 'draft',
      draft: saved?.draft ?? null,
      published: article ?? null,
      scheduledAt: null,
      editVersion: saved?.editVersion ?? revision?.editVersion ?? 1,
      commentsEnabled: true,
    };
  }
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
    if (
      publish &&
      (body?.mode !== 'now' ||
        body.scheduledAt !== null ||
        Object.keys(body).length !== 2)
    ) {
      return fail(400, 'Ожидается немедленная публикация.');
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
        const now = new Date().toISOString();
        const article = {
          id: key,
          title,
          summary,
          bodyMarkdown,
          coverId: coverMediaId ?? null,
          ...(coverMediaId && coverAlt && { coverAlt }),
          ...(coverMediaId && coverCaption && { coverCaption }),
          publishedAt: current.published?.publishedAt ?? now,
          editedAt: current.published ? now : null,
        };
        state.revisions.unshift({
          article,
          images: ids,
          editVersion: current.editVersion + 1,
        });
        state.drafts = state.drafts.filter((row) => row.id !== key);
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
      await deliverNews(access, id);
    }
    return response;
  }
  return [
    http.get(root, ({ request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const query = new URL(request.url).searchParams;
      const page = Number(query.get('page') ?? 1);
      const pageSize = Number(query.get('pageSize') ?? 12);
      const status = query.get('status') ?? 'all';
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 50 ||
        ![
          'all',
          'draft',
          'published',
          'scheduled',
          'trashed',
          'unpublished',
        ].includes(status)
      ) {
        return fail(400, 'Проверьте параметры списка.');
      }
      return access((state) => {
        const keys = new Set([
          ...state.drafts.map((row) => row.id),
          ...state.revisions.map((row) => row.article.id),
          ...published.keys(),
        ]);
        const items = [...keys]
          .map((id) => record(state, id))
          .filter((item) => status === 'all' || item?.status === status);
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
