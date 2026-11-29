import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';

const updates = ['0.4.2', '0.4.1', '0.4.0'].map((version, index) => ({
  id: `mock-update-${index + 1}`,
  version,
  title: `Тестовое обновление ${String(index + 1).padStart(3, '0')}`,
  summary: 'Вымышленный материал для разработки интерфейса.',
  coverUrl: null,
  publishedAt: new Date(Date.UTC(2026, 9, 26 - index * 8, 12)).toISOString(),
}));

/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function updatesHandler(baseUrl, scenario = 'default') {
  return http.get(new URL('updates', baseUrl).href, async ({ request }) => {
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
}
