import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

const notes = [
  {
    title: 'Глобальная карта',
    summary:
      'Разведка, агенты и переговоры в демонстрационной записи об изменениях карты.',
    image: 'map',
    sections: {
      newFeatures:
        '- Пример задачи агента на глобальной карте.\n- Демонстрация списка доступных операций.',
      changes: 'Условия переговоров собраны в одном разделе карточки стороны.',
      fixes:
        'В примере маршрута исправлено отображение последнего участка пути.',
    },
  },
  {
    title: 'Подготовка к миссии',
    summary:
      'Иллюстрация того, как может выглядеть запись об изменениях подготовки отряда.',
    image: 'mission',
    sections: {
      newFeatures: 'Добавлена демонстрационная карточка снаряжения отряда.',
      balance: 'Раздел показывает, как описываются изменения очков действий.',
    },
  },
  {
    title: 'Первый обзор Эоса',
    summary: 'Концепт мира и навигация между материалами проекта.',
    image: 'eos',
    sections: {
      changes:
        'Уточнены подписи к концепту Эоса. Материалы собраны в [разделе «Материалы»](/materials).',
    },
  },
];
const versions = ['0.4.2', '0.4.1', '0.4.0'];

/** @param {string} baseUrl */
function updateCards(baseUrl) {
  return notes.map(({ title, summary, image }, index) => ({
    id: `mock-update-${index + 1}`,
    version: versions[index],
    title,
    summary,
    coverUrl: new URL('images/' + image, baseUrl).href,
    publishedAt: new Date(Date.UTC(2026, 6, 18 - index * 6, 12)).toISOString(),
  }));
}

/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function updatesHandlers(baseUrl, scenario = 'default') {
  const updatesUrl = new URL('updates', baseUrl).href;
  const updates = updateCards(baseUrl);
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
      item && {
        ...item,
        releaseDate: new Date(Date.parse(item.publishedAt) - 86_400_000)
          .toISOString()
          .slice(0, 10),
        sections: notes[updates.indexOf(item)].sections,
        editedAt: null,
        commentsEnabled: false,
      },
    );
  });
  return [listHandler, detailHandler];
}
