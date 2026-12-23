// Модуль cms-media.js — операции раздела mocks.
import { createCmsStore } from './cms-store.js';
import { cmsUpdateHandlers } from './cms-updates.js';
import { cmsNewsHandlers } from './cms-news.js';
import { http, HttpResponse } from 'msw/http';
import { empty, fail, ok } from './account-handlers.js';
import { csrf, snapshot } from './login-session.js';
import { mediaFiles } from './media.js';
import { newsArticles } from './news-fixtures.js';
import { previewSnapshot } from './presskit-archive.js';
import { updateSamples } from './updates.js';

// fixtures — подготавливает набор тестовых данных.
// Вход: baseUrl — Base Url.
// Результат: результат операции fixtures.
/** @typedef {{kind:string,scope:string,resourceId:string,title:string}} Reference */
/** @typedef {{id:string,fileName:string,mimeType:string,createdAt:string,references:Reference[],bytes?:ArrayBuffer,blob?:Blob}} Entry */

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

// denied — обрабатывает отказ в доступе.
// Вход: request — данные обрабатываемого запроса.
// Результат: результат операции denied.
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

// imageType — определяет формат изображения.
// Вход: bytes — двоичные данные.
// Результат: результат операции imageType.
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

// cmsMediaHandlers — обслуживает тестовые запросы медиатеки.
// Вход: baseUrl — Base Url; loadAsset — Load медиафайл.
// Результат: результат операции cmsMediaHandlers.
/** @param {string} baseUrl @param {import('./media.js').LoadMockAsset} loadAsset */
export function cmsMediaHandlers(baseUrl, loadAsset) {
  const list = new URL('cms/media', baseUrl).href;
  const target = list + '/:mediaId';
  const original = fixtures(baseUrl);
  const assets = new Map(original.map((file) => [file.id, file]));
  const access = createCmsStore();
  // entries — перечисляет записи набора.
  // Вход: state — текущее состояние.
  // Результат: результат операции entries.
  /** @param {import('./cms-store.js').State} state */
  function entries(state) {
    const revisions = [...state.revisions, ...state.updateRevisions];
    const hidden = Object.keys(state.materials).filter(
      (key) => state.materials[key].hidden,
    );
    const replaced = new Set(
      revisions.map((row) =>
        'update' in row ? 'update:' + row.update.id : 'news:' + row.article.id,
      ),
    );
    for (const key of hidden) {
      replaced.add(key);
    }
    const items = [...state.uploads, ...original].map((item) => ({
      ...item,
      references: item.references
        .filter(
          (ref) => !state.materials[ref.kind + ':' + ref.resourceId]?.deleted,
        )
        .map((ref) =>
          replaced.has(ref.kind + ':' + ref.resourceId)
            ? { ...ref, scope: 'revision' }
            : ref,
        ),
    }));
    const seen = new Set(hidden);
    for (const row of revisions) {
      const { images } = row;
      const kind = 'update' in row ? 'update' : 'news';
      const article = 'update' in row ? row.update : row.article;
      const key = kind + ':' + article.id;
      const scope = seen.has(key) ? 'revision' : 'published';
      seen.add(key);
      for (const id of images) {
        items
          .find((file) => file.id === id)
          ?.references.push({
            kind,
            scope,
            resourceId: article.id,
            title: article.title,
          });
      }
    }
    for (const [kind, rows] of /** @type {const} */ ([
      ['news', state.drafts],
      ['update', state.updateDrafts],
    ])) {
      for (const row of rows) {
        for (const id of row.images) {
          items
            .find((file) => file.id === id)
            ?.references.push({
              kind,
              scope: 'draft',
              resourceId: row.id,
              title: row.draft.title?.trim() || 'Без названия',
            });
        }
      }
    }
    return items;
  }
  // content — извлекает содержимое материала.
  // Вход: item — текущая запись.
  // Результат: Promise — результат операции content.
  /** @param {Entry} item */
  async function content(item) {
    if (item.blob) {
      return item.blob.arrayBuffer();
    }
    const source = assets.get(item.id);
    if (!source) {
      return undefined;
    }
    source.bytes ??= await loadAsset(source.fileName);
    return source.bytes;
  }
  // metadata — формирует метаданные элемента.
  // Вход: item — текущая запись.
  // Результат: Promise — объект с полями id, url, fileName, mimeType, createdAt, usageCount, sizeBytes.
  /** @param {Entry} item */
  async function metadata(item) {
    const { id, fileName, mimeType, createdAt, references } = item;
    const sizeBytes = item.blob?.size ?? (await content(item))?.byteLength;
    if (!sizeBytes) {
      throw new Error('Нет тестового изображения ' + fileName);
    }
    return {
      id,
      url: new URL('images/' + id, baseUrl).href,
      fileName,
      mimeType,
      createdAt,
      usageCount: references.length,
      sizeBytes,
    };
  }
  // withEntry — добавляет запись в набор.
  // Вход: request — данные обрабатываемого запроса; id — ключ искомого объекта; action — выбранное действие.
  // Результат: Promise — результат операции withEntry.
  /** @param {Request} request @param {unknown} id @param {(entry:Entry)=>Response|Promise<Response>} action */
  async function withEntry(request, id, action) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const entry = (await access(entries)).find((item) => item.id === id);
    return entry ? action(entry) : fail(404, 'Файл не найден.');
  }

  return [
    ...cmsUpdateHandlers(baseUrl, access, denied, new Set(assets.keys())),
    ...cmsNewsHandlers(baseUrl, access, denied, new Set(assets.keys())),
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
      const files = await access(entries);
      const end = page * pageSize;
      const items = await Promise.all(
        files.slice(end - pageSize, end).map(metadata),
      );
      return ok({
        items,
        page,
        pageSize,
        nextPage: end < files.length ? page + 1 : null,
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
        blob: new Blob([bytes], { type: file.type }),
      };
      await access((state) => state.uploads.unshift(entry), true);
      return HttpResponse.json(await metadata(entry), {
        status: 201,
        headers: { 'Cache-Control': 'no-store' },
      });
    }),
    http.delete(
      target,
      ({ request, params }) =>
        denied(request) ??
        access((state) => {
          const entry = entries(state).find(
            (item) => item.id === params.mediaId,
          );
          if (!entry) {
            return fail(404, 'Файл не найден.');
          }
          if (entry.references.length) {
            return fail(409, 'Файл используется в материалах.');
          }
          state.uploads = state.uploads.filter((file) => file.id !== entry.id);
          return empty();
        }, true),
    ),
    http.get(new URL('images/:id', baseUrl).href, ({ params }) => {
      return access((state) =>
        entries(state).find((entry) => entry.id === params.id),
      ).then((item) => {
        if (!item?.references.some((ref) => ref.scope === 'published')) {
          return fail(404, 'Файл не опубликован.');
        }
        return content(item).then(
          (bytes) =>
            new HttpResponse(bytes?.slice(0), {
              headers: {
                'Content-Type': item.mimeType,
                'Cache-Control': 'no-store',
              },
            }),
        );
      });
    }),
  ];
}
