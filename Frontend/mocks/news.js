import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { newsArticles } from './news-fixtures.js';
import { publicationResponse } from './publication.js';

/** @type {import('../apps/web/src/entities/news/api/news.contract.js').NewsSummaryDto[]} */
export const news = newsArticles.map(
  ({ id, title, summary, publishedAt, photoIds }) => ({
    id,
    title,
    summary,
    publishedAt,
    coverUrl: `/api/images/${photoIds[0] ?? 'news-without-cover'}`,
  }),
);

/** @param {string} baseUrl @param {string} photoId */
function imageUrl(baseUrl, photoId) {
  return new URL('images/' + photoId, baseUrl).href;
}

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
    const validPage = Number.isInteger(page) && page >= 1;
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

    const source = scenario === 'empty' ? [] : news;
    const offset = (page - 1) * pageSize;
    return HttpResponse.json(
      source.slice(offset, offset + pageSize).map((item) => ({
        ...item,
        coverUrl: new URL('images/' + item.coverUrl.split('/').at(-1), baseUrl)
          .href,
      })),
    );
  });

  const detailHandler = http.get(newsUrl + '/:id', ({ params }) => {
    const article = newsArticles.find(({ id }) => id === params.id);
    if (!article) {
      return publicationResponse(scenario, undefined);
    }
    const { id, title, summary, publishedAt, photoIds, bodyMarkdown } = article;
    const [coverId, ...otherPhotos] = photoIds;
    const paragraphs = [
      bodyMarkdown,
      ...otherPhotos.map(
        (photoId, index) =>
          `![Фото из публикации ${index + 2}](${imageUrl(baseUrl, photoId)})`,
      ),
    ];
    return publicationResponse(scenario, {
      id,
      title,
      summary,
      publishedAt,
      coverUrl: coverId ? imageUrl(baseUrl, coverId) : null,
      bodyMarkdown: paragraphs.join('\n\n'),
      editedAt: null,
      commentsEnabled: false,
    });
  });
  return [newsHandler, detailHandler];
}
