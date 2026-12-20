import { http, HttpResponse } from 'msw/http';
import { empty, fail, ok } from './account-handlers.js';
import { csrf, snapshot } from './login-session.js';
import { mediaFiles } from './media.js';
import { newsArticles } from './news-fixtures.js';
import { previewSnapshot } from './presskit-archive.js';
import { updateSamples } from './updates.js';

/** @typedef {{kind:string,scope:string,resourceId:string,title:string}} Reference */
/** @typedef {{id:string,fileName:string,mimeType:string,createdAt:string,references:Reference[],bytes?:ArrayBuffer}} Entry */

/** @param {string} baseUrl */
function fixtures(baseUrl) {
  /** @type {Map<string,Entry>} */
  const items = new Map();
  for (const [id, fileName] of mediaFiles) {
    items.set(id, {
      id,
      fileName,
      mimeType: 'image/webp',
      createdAt: '2026-07-21T12:00:00Z',
      references: [
        {
          kind: 'presskit',
          scope: 'published',
          resourceId: 'presskit',
          title: 'Материалы для прессы',
        },
        {
          kind: 'presskit',
          scope: 'archive',
          resourceId: previewSnapshot,
          title: 'ZIP',
        },
      ],
    });
  }
  for (const update of updateSamples(baseUrl)) {
    if (update.coverUrl) {
      const id = new URL(update.coverUrl).pathname.split('/').pop();
      items.get(id ?? '')?.references.push({
        kind: 'update',
        scope: 'published',
        resourceId: update.id,
        title: update.title,
      });
    }
  }
  for (const article of newsArticles) {
    const ids = new Set(
      article.bodyMarkdown.match(/(?<=\/api\/images\/)news-photo-\d+/g),
    );
    if (article.coverId) {
      ids.add(article.coverId);
    }
    for (const id of ids) {
      if (!items.has(id)) {
        items.set(id, {
          id,
          fileName: id + '.jpg',
          mimeType: 'image/jpeg',
          createdAt: article.publishedAt,
          references: [],
        });
      }
      items.get(id)?.references.push({
        kind: 'news',
        scope: 'published',
        resourceId: article.id,
        title: article.title,
      });
    }
  }
  return [...items.values()];
}

/** @param {Request} request */
function denied(request) {
  const session = snapshot();
  if (!session.user) {
    return fail(401, 'Войдите снова.');
  }
  if (
    !session.capabilities.canUseCms ||
    session.state !== 'active' ||
    (request.method !== 'GET' && request.headers.get('X-CSRF-Token') !== csrf)
  ) {
    return fail(403, 'Недостаточно прав.');
  }
}

/** @param {ArrayBuffer} bytes */
function imageType(bytes) {
  const header = String.fromCharCode(
    ...new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength)),
  );
  if (header.startsWith('\xff\xd8\xff')) {
    return 'image/jpeg';
  }
  if (header.startsWith('\x89PNG\r\n\x1a\n')) {
    return 'image/png';
  }
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') {
    return 'image/webp';
  }
}

/** @param {string} baseUrl @param {import('./media.js').LoadMockAsset} loadAsset */
export function cmsMediaHandlers(baseUrl, loadAsset) {
  const list = new URL('cms/media', baseUrl).href;
  const target = list + '/:mediaId';
  const entries = fixtures(baseUrl);
  /** @param {Entry} item */
  async function content(item) {
    item.bytes ??= await loadAsset(item.fileName);
    return item.bytes;
  }
  /** @param {Entry} item */
  async function metadata(item) {
    const { id, fileName, mimeType, createdAt, references } = item;
    const bytes = await content(item);
    if (!bytes) {
      throw new Error('Нет тестового изображения ' + fileName);
    }
    return {
      id,
      url: new URL('images/' + id, baseUrl).href,
      fileName,
      mimeType,
      createdAt,
      usageCount: references.length,
      sizeBytes: bytes.byteLength,
    };
  }
  /** @param {Request} request @param {unknown} id @param {(entry:Entry)=>Response|Promise<Response>} action */
  function withEntry(request, id, action) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const entry = entries.find((item) => item.id === id);
    return entry ? action(entry) : fail(404, 'Файл не найден.');
  }

  return [
    http.get(list, async ({ request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const params = new URL(request.url).searchParams;
      const page = Number(params.get('page') ?? 1);
      const pageSize = Number(params.get('pageSize') ?? 12);
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 50
      ) {
        return fail(400, 'Проверьте параметры страницы.');
      }
      const end = page * pageSize;
      const items = await Promise.all(
        entries.slice(end - pageSize, end).map(metadata),
      );
      return ok({
        items,
        page,
        pageSize,
        nextPage: end < entries.length ? page + 1 : null,
      });
    }),
    http.get(target, ({ request, params }) =>
      withEntry(request, params.mediaId, async (entry) =>
        ok(await metadata(entry)),
      ),
    ),
    http.get(target + '/references', ({ request, params }) =>
      withEntry(request, params.mediaId, (entry) =>
        ok({ items: entry.references }),
      ),
    ),
    http.get(target + '/content', ({ request, params }) =>
      withEntry(request, params.mediaId, async (entry) => {
        const bytes = await content(entry);
        if (!bytes) {
          return fail(404, 'Файл не найден.');
        }
        return new HttpResponse(bytes.slice(0), {
          headers: {
            'Content-Type': entry.mimeType,
            'Cache-Control': 'no-store',
          },
        });
      }),
    ),
    http.post(list, async ({ request }) => {
      const error = denied(request);
      if (error) {
        return error;
      }
      const form = await request.formData().catch(() => null);
      const file = form?.get('file');
      if (
        !form ||
        !file ||
        typeof file === 'string' ||
        [...form.keys()].length !== 1 ||
        !file.name ||
        !file.size
      ) {
        return fail(422, 'Выберите одно изображение.');
      }
      if (file.size > 5242880) {
        return fail(413, 'Размер файла превышает 5 МБ.');
      }
      const bytes = await file.arrayBuffer();
      if (imageType(bytes) !== file.type) {
        return fail(422, 'Неверный формат изображения.');
      }
      const entry = {
        id: crypto.randomUUID(),
        fileName: file.name,
        mimeType: file.type,
        createdAt: new Date().toISOString(),
        references: [],
        bytes,
      };
      entries.unshift(entry);
      return HttpResponse.json(await metadata(entry), {
        status: 201,
        headers: { 'Cache-Control': 'no-store' },
      });
    }),
    http.delete(target, ({ request, params }) =>
      withEntry(request, params.mediaId, (entry) => {
        if (entry.references.length) {
          return fail(409, 'Файл используется в материалах.');
        }
        entries.splice(entries.indexOf(entry), 1);
        return empty();
      }),
    ),
    http.get(new URL('images/:id', baseUrl).href, ({ params }) => {
      const item = entries.find((entry) => entry.id === params.id);
      if (!item?.references.some((ref) => ref.scope === 'published')) {
        return fail(404, 'Файл не опубликован.');
      }
      return content(item).then(
        (bytes) =>
          new HttpResponse(bytes?.slice(0), {
            headers: { 'Content-Type': item.mimeType },
          }),
      );
    }),
  ];
}
