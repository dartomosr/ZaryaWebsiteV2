// Модуль news.js — операции раздела mocks.
import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicArticles as newsArticles } from './publication-sync.js';
import { publicationResponse } from './publication.js';

/** @type {import('../apps/web/src/entities/news/api/news.contract.js').NewsSummaryDto[]} */
export const news = summaries();
// summaries — формирует краткие описания.
// Вход: нет параметров.
// Результат: результат операции summaries.
function summaries() {
  return newsArticles.map(({ id, title, summary, publishedAt, coverId }) => ({
    id,
    title,
    summary,
    publishedAt,
    coverUrl: coverId ? `/api/images/${coverId}` : null,
  }));
}

// newsHandlers — обслуживает запросы новостей через MSW.
// Вход: baseUrl — Base Url; scenario — Scenario.
// Результат: результат операции newsHandlers.
/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function newsHandlers(baseUrl, scenario = 'default') {
  const newsUrl = new URL('news', baseUrl).href;

  const newsHandler = http.get(newsUrl, async ({ request }) => {
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page') ?? 1);
    const pageSize = Number(query.get('pageSize') ?? 12);
    const validPage = Number.isInteger(page) && page >= 1 && page <= 2147483647;
    const validPageSize =
      Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 50;

    if (!validPage || !validPageSize) {
      /** @type {Record<string, string[]>} */
      const errors = {};

      if (!validPage) {
        errors.page = ['Значение должно быть целым числом от 1.'];
      }

      if (!validPageSize) {
        errors.pageSize = ['Значение должно быть целым числом от 1 до 50.'];
      }

      return HttpResponse.json(
        {
          code: 'INVALID_QUERY',
          message: 'Некорректные параметры запроса.',
          errors,
        },
        { status: 400 },
      );
    }

    if (scenario === 'slow') {
      await delay(1500);
    }

    if (scenario === 'network-error') {
      return HttpResponse.error();
    }

    const nextPageError = scenario === 'next-page-error' && page > 1;

    if (scenario === 'error' || nextPageError) {
      return HttpResponse.json(
        {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Сервис временно недоступен.',
        },
        { status: 503 },
      );
    }

    const source = scenario === 'empty' ? [] : summaries();
    const offset = (page - 1) * pageSize;
    return HttpResponse.json(
      source.slice(offset, offset + pageSize).map((item) => ({
        ...item,
        coverUrl: item.coverUrl ? new URL(item.coverUrl, baseUrl).href : null,
      })),
    );
  });

  const detailHandler = http.get(newsUrl + '/:id', ({ params }) => {
    const article = newsArticles.find(({ id }) => id === params.id);
    if (!article) {
      return publicationResponse(scenario, undefined);
    }
    const {
      id,
      title,
      summary,
      publishedAt,
      coverId,
      bodyMarkdown,
      coverAlt,
      coverCaption,
    } = article;
    return publicationResponse(scenario, {
      id,
      title,
      summary,
      publishedAt,
      coverUrl: coverId
        ? new URL(`/api/images/${coverId}`, baseUrl).href
        : null,
      bodyMarkdown,
      ...(coverAlt && { coverAlt }),
      ...(coverCaption && { coverCaption }),
      editedAt: article.editedAt,
      commentsEnabled: article.commentsEnabled ?? true,
    });
  });
  return [newsHandler, detailHandler];
}
