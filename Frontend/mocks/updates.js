import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

const archive = [
  {
    version: '0.4.2',
    title: 'Глобальная карта',
    summary:
      'Уточнили маршруты разведки и упростили просмотр условий переговоров.',
    image: 'map',
    sections: {
      newFeatures:
        '- Добавили сводку по выбранному маршруту.\n- В списке операций видна ожидаемая длительность.',
      changes: 'Условия переговоров теперь собраны в карточке стороны.',
      fixes:
        'Последний участок маршрута больше не исчезает при уменьшении масштаба.',
    },
  },
  {
    version: '0.4.1',
    title: 'Подготовка к миссии',
    summary:
      'Снаряжение отряда теперь можно проверить перед выходом на задание.',
    image: 'mission',
    sections: {
      newFeatures: 'Карточка бойца показывает занятые и свободные слоты.',
      balance: 'Тяжёлое снаряжение занимает больше места в запасе отряда.',
    },
  },
  {
    version: '0.4.0',
    title: 'Первый обзор Эоса',
    summary:
      'Обновили подписи на карте и разнесли справочные материалы по разделам.',
    image: 'eos',
    sections: {
      changes: 'Материалы собраны в [одноимённом разделе](/materials).',
    },
  },
  {
    version: '0.3.4',
    title: 'Маршрут после перезагрузки',
    summary: 'Восстановили отметки маршрута после загрузки сохранения.',
    image: null,
    sections: {
      fixes:
        'Промежуточные точки читаются из сохранения вместе с конечной целью.',
    },
  },
  {
    version: '0.3.2',
    title: 'Снаряжение разведчика',
    summary: 'Облегчили стартовый комплект разведчика.',
    image: null,
    sections: {
      balance:
        'Запасной комплект больше не занимает дополнительный слот в рюкзаке.',
    },
  },
  {
    version: '0.3.1',
    title: 'Подписи на карте',
    summary: 'Подписи удалённых точек больше не перекрывают выбранный маршрут.',
    image: null,
    sections: {
      fixes:
        'При наведении подпись выбранной точки выводится поверх остальных.',
    },
  },
  {
    version: '0.3.0',
    title: 'Планирование маршрутов',
    summary:
      'Можно собрать маршрут из нескольких остановок и изменить их порядок.',
    image: 'map',
    sections: {
      newFeatures:
        '- Добавлены промежуточные точки.\n- Остановки можно переставлять в списке маршрута.',
    },
  },
  {
    version: '0.2.2',
    title: 'Горячие клавиши карты',
    summary: 'Исправили конфликт между клавишей отмены и закрытием карты.',
    image: null,
    sections: {
      fixes: 'Первое нажатие отменяет выбор, второе закрывает карту.',
    },
  },
  {
    version: '0.2.1',
    title: 'Стартовые припасы',
    summary: 'Пересмотрели распределение припасов перед первой вылазкой.',
    image: null,
    sections: {
      balance:
        'Свободный запас увеличен за счёт менее полезных стартовых предметов.',
    },
  },
  {
    version: '0.1.3',
    title: 'Подсказки управления',
    summary: 'Подсказки теперь показывают назначенную клавишу действия.',
    image: null,
    sections: {
      changes: 'После переназначения клавиши подпись обновляется сразу.',
    },
  },
  {
    version: '0.1.0',
    title: 'Первый тактический прототип',
    summary:
      'Собрали базовое перемещение, укрытия и завершение хода в одном сценарии.',
    image: null,
    sections: {
      newFeatures:
        '- Отображаются доступные клетки.\n- Перед подтверждением хода можно проверить укрытие.',
    },
  },
  {
    version: '0.0.4',
    title: 'Быстрый перезапуск',
    summary:
      'Перезапуск сценария больше не оставляет выделение предыдущего отряда.',
    image: null,
    sections: {
      fixes: 'При перезапуске очищаются выделение и предпросмотр пути.',
    },
  },
  {
    version: '0.0.2',
    title: 'Сброс выбора клетки',
    summary: 'Убрали зависание выделения после отмены движения.',
    image: null,
    sections: {
      fixes: 'При отмене временная подсветка снимается сразу.',
    },
  },
  {
    version: '0.0.0',
    title: 'Первая внутренняя сборка',
    summary: 'Добавили пустую карту для проверки ходов и выбора бойца.',
    image: null,
    sections: {
      newFeatures: 'Доступны выбор бойца, перемещение и завершение хода.',
    },
  },
];

const extendedArchive = [
  {
    version: '1.0.0',
    title: 'Кампания: от подготовки отряда до разбора результатов операции',
    summary:
      'Объединили подготовку, тактический бой и отчёт после операции. Перед выходом можно проверить снаряжение, а после возвращения — посмотреть потери, расход припасов и выполненные задачи.',
    image: 'mission',
    sections: {
      newFeatures:
        '- Перед выходом доступна сводка снаряжения.\n- После операции открывается отчёт с выполненными задачами.',
      changes: 'Отчёт и карта кампании теперь доступны из одного экрана.',
      fixes:
        'При загрузке сохранения завершённая операция больше не открывается повторно.',
      balance: 'Стартовые припасы перераспределены между бойцами.',
    },
  },
  {
    version: '0.9.3',
    title: 'Восстановление после вылета',
    summary:
      'Исправили возврат в кампанию после закрытия игры во время перехода между экранами.',
    image: null,
    sections: {
      fixes: 'Сохранение записывается до начала перехода.',
    },
  },
  {
    version: '0.9.2',
    title: 'Темп первой операции',
    summary:
      'Снизили давление на первых ходах и убрали лишнее ожидание между действиями.',
    image: null,
    sections: {
      balance: 'Подкрепление противника не появляется в первый ход.',
      changes: 'Анимация завершения хода стала короче.',
    },
  },
  {
    version: '0.9.1',
    title: 'Отчёт о потерях',
    summary: 'Уточнили, как в отчёте различаются раненые и выбывшие бойцы.',
    image: null,
    sections: {
      changes: 'Статусы выводятся отдельными строками.',
    },
  },
  {
    version: '0.9.0',
    title: 'Отчёт после операции',
    summary: 'Добавили сводку целей, потерь и израсходованных припасов.',
    image: 'mission',
    sections: {
      newFeatures:
        'Сводка показывает выполненные задачи и результат каждого бойца.',
    },
  },
  {
    version: '0.8.8',
    title: 'Загрузка кампании',
    summary: 'Исправили зависание при загрузке сохранения с открытой картой.',
    image: null,
    sections: {
      fixes: 'Карта восстанавливается после загрузки положения отряда.',
    },
  },
  {
    version: '0.8.7',
    title: 'Сохранения перед выходом',
    summary:
      'Автосохранение теперь создаётся после подтверждения состава отряда.',
    image: null,
    sections: {
      changes: 'Сохранение получает название операции и отметку времени.',
    },
  },
  {
    version: '0.8.6',
    title: 'Восстановление расходников',
    summary:
      'Расходники больше не восстанавливаются дважды при повторном входе в миссию.',
    image: null,
    sections: {
      fixes: 'Остаток считывается из последнего сохранения.',
    },
  },
  {
    version: '0.8.5',
    title: 'Запас хода',
    summary: 'Подровняли стоимость передвижения по пересечённой местности.',
    image: null,
    sections: {
      balance:
        'Короткие обходы больше не обходятся дороже длинного маршрута через препятствия.',
    },
  },
  {
    version: '0.8.4',
    title: 'Очередь ходов',
    summary: 'Исправили скачок очереди при выводе бойца из строя.',
    image: null,
    sections: {
      fixes: 'Следующий участник остаётся выбранным после обновления списка.',
    },
  },
  {
    version: '0.8.3',
    title: 'Настройки камеры',
    summary: 'Объединили параметры скорости и сглаживания камеры.',
    image: null,
    sections: {
      changes: 'Настройки камеры вынесены в отдельную группу.',
    },
  },
  {
    version: '0.8.2',
    title: 'Укрытия на границе карты',
    summary:
      'Подсветка укрытия больше не появляется за пределами игровой зоны.',
    image: null,
    sections: {
      fixes: 'Учитываются только доступные клетки.',
    },
  },
  {
    version: '0.8.1',
    title: 'Ранения и лечение',
    summary: 'Увеличили время на эвакуацию раненых бойцов.',
    image: null,
    sections: {
      balance: 'Полевое лечение доступно на один ход дольше.',
    },
  },
  {
    version: '0.7.10',
    title: 'Поворот камеры у края карты',
    summary:
      'Убрали рывок камеры при переходе между видом сверху и обычным ракурсом.',
    image: null,
    sections: {
      fixes: 'Оба режима используют одно ограничение области перемещения.',
    },
  },
  {
    version: '0.7.0',
    title: 'Тактическая камера',
    summary: 'Добавили вид сверху и быстрый переход к выбранному бойцу.',
    image: 'map',
    sections: {
      newFeatures:
        '- Камеру можно переключать в режим обзора.\n- Двойной выбор бойца центрирует камеру.',
    },
  },
  {
    version: '0.6.4',
    title: 'Точность на дальней дистанции',
    summary: 'Уменьшили преимущество стрельбы издалека без подготовки.',
    image: null,
    sections: {
      balance:
        'Штраф за дальность заметнее за пределами эффективной дистанции.',
    },
  },
  {
    version: '0.6.3',
    title: 'Предпросмотр выстрела',
    summary: 'Процент попадания теперь обновляется при смене цели.',
    image: null,
    sections: {
      fixes: 'При наведении на новую цель значение рассчитывается заново.',
    },
  },
  {
    version: '0.6.2',
    title: 'Расход боеприпасов',
    summary: 'Перераспределили боеприпасы в начальных комплектах.',
    image: null,
    sections: {
      balance: 'Базовый комплект получает больше патронов, тяжёлый — меньше.',
    },
  },
  {
    version: '0.6.1',
    title: 'Выбор цели',
    summary: 'Изменили приоритет наведения для тесно стоящих целей.',
    image: null,
    sections: {
      changes: 'При равном расстоянии выбирается цель ближе к центру курсора.',
    },
  },
  {
    version: '0.5.2',
    title: 'Порядок бойцов в отряде',
    summary:
      'Исправили самопроизвольную перестановку бойцов после смены снаряжения.',
    image: null,
    sections: {
      fixes: 'Порядок сохраняется независимо от занятых слотов.',
    },
  },
  {
    version: '0.5.1',
    title: 'Состав стартового отряда',
    summary: 'Выровняли нагрузку на бойцов перед первой операцией.',
    image: null,
    sections: {
      balance: 'Общие припасы теперь распределены между несколькими бойцами.',
    },
  },
  {
    version: '0.5.0',
    title: 'Снаряжение отряда',
    summary: 'Добавили общий запас и экран распределения предметов.',
    image: 'mission',
    sections: {
      newFeatures: 'Предметы можно переносить между общим запасом и бойцами.',
      changes: 'Занятые слоты выделяются прямо в карточке бойца.',
    },
  },
];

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

/**
 * @param {string} baseUrl
 * @param {string} [scenario]
 */
export function updatesHandlers(baseUrl, scenario = 'default') {
  const updatesUrl = new URL('updates', baseUrl).href;
  const entries = [...extendedArchive, ...archive];
  const updates = updateCards(baseUrl, entries, extendedArchive.length);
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
        sections: entries[updates.indexOf(item)].sections,
        editedAt: null,
        commentsEnabled: false,
      },
    );
  });
  return [listHandler, detailHandler];
}
