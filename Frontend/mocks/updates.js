// Модуль updates.js — операции раздела mocks.
import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

import { publicUpdates, isHidden } from './publication-sync.js';
import { archive, extendedArchive } from './update-fixtures.js';

// updateCards — обновляет Cards.
// Вход: baseUrl — Base Url; entries — список элементов; addedCount — Added Count.
// Результат: результат операции updateCards.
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

// updateSamples — обновляет Samples.
// Вход: baseUrl — Base Url.
// Результат: результат операции updateSamples.
/** @param {string} baseUrl */
export function updateSamples(baseUrl) {
  return updateCards(baseUrl, entries, extendedArchive.length);
}

// commentsEnabled — проверяет возможность обсуждения материала.
// Вход: id — ключ искомого объекта.
// Результат: результат операции commentsEnabled.
/** @param {string} id */
export function commentsEnabled(id) {
  return publicUpdates.get(id)?.commentsEnabled ?? id !== 'mock-update-2';
}

// updatesHandlers — настраивает тестовую выдачу обновлений.
// Вход: baseUrl — Base Url; scenario — Scenario.
// Результат: результат операции updatesHandlers.
/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function updatesHandlers(baseUrl, scenario = 'default') {
  const updatesUrl = new URL('updates', baseUrl).href;
  const samples = updateSamples(baseUrl).map(publishedUpdate);
  // releases — собирает выпуски игры.
  // Вход: нет параметров.
  // Результат: результат операции releases.
  function releases() {
    /** @type {Map<string,ReturnType<typeof publicUpdate>|ReturnType<typeof publishedUpdate>>} */
    const items = new Map(samples.map((item) => [item.id, item]));
    for (const update of publicUpdates.values()) {
      items.set(update.id, publicUpdate(update, baseUrl));
    }
    return [...items.values()]
      .filter((item) => !isHidden('update', item.id))
      .sort(
        (a, b) =>
          b.publishedAt.localeCompare(a.publishedAt) ||
          a.id.localeCompare(b.id),
      );
  }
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

    const source =
      scenario === 'empty'
        ? []
        : releases().map(
            ({ id, version, title, summary, coverUrl, publishedAt }) => ({
              id,
              version,
              title,
              summary,
              coverUrl,
              publishedAt,
            }),
          );
    const offset = (page - 1) * pageSize;
    return HttpResponse.json({
      items: source.slice(offset, offset + pageSize),
      page,
      pageSize,
      nextPage: offset + pageSize < source.length ? page + 1 : null,
    });
  });
  const detailHandler = http.get(updatesUrl + '/:id', ({ params }) => {
    const item = releases().find(({ id }) => id === params.id);
    return publicationResponse(scenario, item);
  });
  return [listHandler, detailHandler];
}

// publicUpdate — формирует публичное описание выпуска.
// Вход: update — версию игры; baseUrl — Base Url.
// Результат: объект с полями coverUrl.
/** @param {import('./cms-store.js').Update} update @param {string} baseUrl */
export function publicUpdate(update, baseUrl) {
  const { coverId, ...fields } = update;
  return {
    ...fields,
    coverUrl: coverId ? new URL('images/' + coverId, baseUrl).href : null,
  };
}
// publishedUpdate — выбирает опубликованную редакцию выпуска.
// Вход: item — текущая запись; index — позиция элемента.
// Результат: объект с полями releaseDate, sections, editedAt, commentsEnabled.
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
