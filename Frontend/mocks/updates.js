import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

import { archive, extendedArchive } from './update-fixtures.js';

/**
 * @param {string} baseUrl
 * @param {{version: string, title: string, summary: string, image: string | null}[]} entries
 * @param {number} addedCount
 */
function updateCards(baseUrl, entries, addedCount) {
  return entries.map(({ version, title, summary, image }, index) => ({
    id:
      index < addedCount
        ? `mock-update-archive-${version}`
        : `mock-update-${index - addedCount + 1}`,
    version,
    title,
    summary,
    coverUrl: image ? new URL('images/' + image, baseUrl).href : null,
    publishedAt: new Date(
      Date.UTC(
        2026,
        6,
        18 + (addedCount - index) * (index < addedCount ? 1 : 6),
        12,
      ),
    ).toISOString(),
  }));
}

const entries = [...extendedArchive, ...archive];

/** @param {string} baseUrl */
export function updateSamples(baseUrl) {
  return updateCards(baseUrl, entries, extendedArchive.length);
}

/** @param {string} id */
export function commentsEnabled(id) {
  return id !== 'mock-update-2';
}

/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function updatesHandlers(baseUrl, scenario = 'default') {
  const updatesUrl = new URL('updates', baseUrl).href;
  const updates = updateSamples(baseUrl);
  const listHandler = http.get(updatesUrl, async ({ request }) => {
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
      return HttpResponse.json(
        { code: 'INVALID_QUERY', message: 'Некорректные параметры запроса.' },
        { status: 400 },
      );
    }

    if (scenario === 'slow') {
      await delay(1500);
    }
    if (scenario === 'network-error') {
      return HttpResponse.error();
    }
    if (scenario === 'error' || (scenario === 'next-page-error' && page > 1)) {
      return HttpResponse.json(
        { code: 'SERVICE_UNAVAILABLE', message: 'Сервис временно недоступен.' },
        { status: 503 },
      );
    }

    const source = scenario === 'empty' ? [] : updates;
    const offset = (page - 1) * pageSize;
    return HttpResponse.json({
      items: source.slice(offset, offset + pageSize),
      page,
      pageSize,
      nextPage: offset + pageSize < source.length ? page + 1 : null,
    });
  });
  const detailHandler = http.get(updatesUrl + '/:id', ({ params }) => {
    const item = updates.find(({ id }) => id === params.id);
    return publicationResponse(
      scenario,
      item && publishedUpdate(item, updates.indexOf(item)),
    );
  });
  return [listHandler, detailHandler];
}

/** @param {ReturnType<typeof updateSamples>[number]} item @param {number} index */
export function publishedUpdate(item, index) {
  return {
    ...item,
    releaseDate: new Date(Date.parse(item.publishedAt) - 86_400_000)
      .toISOString()
      .slice(0, 10),
    sections: entries[index].sections,
    editedAt: null,
    commentsEnabled: commentsEnabled(item.id),
  };
}
