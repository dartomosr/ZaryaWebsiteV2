// Модуль discussion-fixtures.js — операции раздела mocks.
import { newsArticles } from './news-fixtures.js';

// Только демонстрационные профили и реплики, не цитаты подписчиков.
const readers = [
  'Мира',
  'Север',
  'Лев Орлов',
  'Ника',
  'Космос',
  'Соня Ветрова',
  'Тихон',
  'Ася',
];

/** @typedef {{ reader:number, text:string, replyTo?:number }} Sample */
/** @type {Record<string,{like:number,dislike:number,comments:Sample[]}>} */
export const discussions = {
  'telegram-74': {
    like: 128,
    dislike: 6,
    comments: [
      {
        reader: 3,
        text: 'С возвращением! Я бы почитала, как вы делаете локации. От первого наброска до того, что видит игрок.',
      },
      {
        reader: 1,
        text: 'А ещё интересно сравнить старые и новые версии одного и того же места.',
        replyTo: 0,
      },
      {
        reader: 3,
        text: 'Да! Особенно если покажут, от чего в итоге отказались и почему.',
        replyTo: 1,
      },
      {
        reader: 4,
        text: 'Голосую за музыку. Можно как-нибудь послушать пару черновиков?',
      },
      {
        reader: 2,
        text: 'Хочется увидеть несколько минут игры без монтажа. Просто один бой от начала до конца.',
      },
      {
        reader: 0,
        text: 'Плюсую. И с комментариями разработчика, чтобы понять, почему он выбрал именно такой ход.',
        replyTo: 4,
      },
      {
        reader: 5,
        text: 'А мне нравились ваши заметки про будни команды. Будут ещё?',
      },
    ],
  },
  'telegram-73': {
    like: 94,
    dislike: 2,
    comments: [
      {
        reader: 6,
        text: 'Поздравляю с защитой! Какой вопрос от комиссии больше всего запомнился?',
      },
      { reader: 7, text: 'А запись выступления осталась?', replyTo: 0 },
      {
        reader: 0,
        text: 'Следила за вами с осени. Очень рада, что вы продолжаете работу и после защиты.',
      },
      { reader: 4, text: 'Удачи в самостоятельном плавании!' },
    ],
  },
  'telegram-72': {
    like: 71,
    dislike: 4,
    comments: [
      {
        reader: 1,
        text: 'Кажется, совсем недавно читал первый пост. А уже год прошёл.',
      },
      { reader: 5, text: 'Удачи на защите! Буду держать кулачки.' },
      { reader: 2, text: 'Покажете потом, как всё прошло?', replyTo: 1 },
    ],
  },
  'telegram-70': {
    like: 57,
    dislike: 1,
    comments: [{ reader: 6, text: 'С Днём Победы!' }],
  },
  'telegram-65': {
    like: 81,
    dislike: 7,
    comments: [
      {
        reader: 0,
        text: 'Надолго зависла на скриншотах. Столько мелких деталей!',
      },
      { reader: 4, text: 'Интересно было бы увидеть то же место в движении.' },
    ],
  },
  'telegram-63': {
    like: 63,
    dislike: 3,
    comments: [
      { reader: 7, text: 'А сколько времени уходит на один такой объект?' },
    ],
  },
  'telegram-61': {
    like: 105,
    dislike: 9,
    comments: [
      {
        reader: 2,
        text: 'Любопытно, как противники поведут себя, если долго сидеть в укрытии.',
      },
      {
        reader: 6,
        text: 'Вот бы увидеть пару примеров из тестов.',
        replyTo: 0,
      },
    ],
  },
  'telegram-59': {
    like: 88,
    dislike: 5,
    comments: [
      {
        reader: 1,
        text: 'Как понять до перемещения, с какой стороны меня прикроет укрытие?',
      },
    ],
  },
  'telegram-57': {
    like: 39,
    dislike: 0,
    comments: [{ reader: 5, text: 'Спасибо за поздравления!' }],
  },
  'telegram-55': {
    like: 78,
    dislike: 4,
    comments: [
      { reader: 3, text: 'Можно будет перечитать предыдущие реплики?' },
      {
        reader: 0,
        text: 'Мне бы тоже пригодилось. Часто отвлекаюсь и пропускаю пару строк.',
        replyTo: 0,
      },
    ],
  },
  'telegram-53': {
    like: 51,
    dislike: 2,
    comments: [{ reader: 4, text: 'Спасибо, что делитесь процессом!' }],
  },
  'telegram-51': {
    like: 46,
    dislike: 3,
    comments: [
      { reader: 7, text: 'Про что сложнее всего написать в таких отчётах?' },
    ],
  },
  'telegram-48': {
    like: 34,
    dislike: 2,
    comments: [
      {
        reader: 2,
        text: 'Было бы здорово увидеть ускоренную запись одного рабочего дня.',
      },
    ],
  },
  'telegram-45': {
    like: 76,
    dislike: 5,
    comments: [
      {
        reader: 0,
        text: 'Как вы следите за тем, чтобы в сюжете не появлялись противоречия?',
      },
    ],
  },
  'telegram-44': {
    like: 64,
    dislike: 1,
    comments: [
      {
        reader: 5,
        text: 'Успехов в новом году! Особенно жду новостей про графику.',
      },
    ],
  },
  'telegram-43': {
    like: 52,
    dislike: 2,
    comments: [
      { reader: 6, text: 'Хороший повод перелистать самые первые записи.' },
    ],
  },
  'telegram-34': {
    like: 61,
    dislike: 3,
    comments: [{ reader: 7, text: 'А будет продолжение про Илью?' }],
  },
  'telegram-31': {
    like: 45,
    dislike: 4,
    comments: [
      {
        reader: 2,
        text: 'Интересно, насколько разными получатся два прохождения.',
      },
    ],
  },
  'telegram-29': {
    like: 59,
    dislike: 2,
    comments: [
      { reader: 1, text: 'Как на экране будет видно перепад высоты?' },
    ],
  },
  'telegram-27': {
    like: 73,
    dislike: 6,
    comments: [{ reader: 4, text: 'Хочется рассмотреть карту поближе.' }],
  },
  'telegram-25': {
    like: 86,
    dislike: 2,
    comments: [
      { reader: 3, text: 'Обожаю такие разборы. Остались ещё ранние эскизы?' },
    ],
  },
  'telegram-24': {
    like: 41,
    dislike: 3,
    comments: [
      {
        reader: 6,
        text: 'Пришлось вернуться к предыдущему посту и перечитать его.',
      },
    ],
  },
  'telegram-22': {
    like: 37,
    dislike: 4,
    comments: [
      {
        reader: 0,
        text: 'А можно будет где-нибудь почитать всю историю по порядку?',
      },
    ],
  },
  'telegram-20': {
    like: 58,
    dislike: 2,
    comments: [
      { reader: 5, text: 'Мне бы к таким постам ещё карту для наглядности.' },
    ],
  },
  'telegram-18': {
    like: 44,
    dislike: 2,
    comments: [{ reader: 7, text: 'Буду ждать следующую часть!' }],
  },
  'telegram-17': {
    like: 32,
    dislike: 0,
    comments: [{ reader: 4, text: 'Почаще бы такие заметки изнутри команды.' }],
  },
  'telegram-16': {
    like: 53,
    dislike: 3,
    comments: [{ reader: 3, text: 'Кого из персонажей придумали первым?' }],
  },
  'telegram-15': {
    like: 68,
    dislike: 5,
    comments: [
      {
        reader: 6,
        text: 'А можно увидеть небольшой фрагмент игрового процесса?',
      },
    ],
  },
  'telegram-13': {
    like: 42,
    dislike: 1,
    comments: [
      { reader: 1, text: 'Приятно познакомиться. Удачи всей команде!' },
    ],
  },
  'telegram-12': {
    like: 49,
    dislike: 3,
    comments: [
      { reader: 0, text: 'Любопытно, сколько вариантов стиля вы перебрали.' },
    ],
  },
  'telegram-11': {
    like: 28,
    dislike: 1,
    comments: [
      {
        reader: 2,
        text: 'А что появилось раньше, идея мира или механика игры?',
      },
    ],
  },
  'telegram-8': {
    like: 36,
    dislike: 2,
    comments: [
      { reader: 5, text: 'Будет версия логотипа для обоев на телефон?' },
    ],
  },
};

/** @type {Record<string, Sample[]>} */
const updateComments = {
  'mock-update-1': [
    { reader: 0, text: 'Где теперь посмотреть длительность маршрута?' },
    { reader: 1, text: 'В списке операций, рядом с названием.', replyTo: 0 },
    {
      reader: 3,
      text: 'Удобно, что условия переговоров теперь собраны в одном месте.',
    },
  ],
  'mock-update-2': [
    { reader: 2, text: 'Спасибо за подробное описание изменений!' },
  ],
};

// initialComments — готовит исходную ветвь обсуждения.
// Вход: updates — обновления.
// Результат: результат операции initialComments.
/** @param {{id:string,publishedAt:string}[]} updates */
export function initialComments(updates) {
  const materials = [
    ...newsArticles.map((item) => ({
      ...item,
      materialType: /** @type {const} */ ('news'),
    })),
    ...updates.map((item) => ({
      ...item,
      materialType: /** @type {const} */ ('update'),
    })),
  ];
  return materials.flatMap(({ id: materialId, publishedAt, materialType }) => {
    const samples =
      (materialType === 'news'
        ? discussions[materialId]?.comments
        : updateComments[materialId]) ?? [];
    /** @param {number} index */
    const key = (index) =>
      materialType + '-' + materialId + '-comment-' + index;
    /** @param {number} index @returns {number} */
    function root(index) {
      const parent = samples[index].replyTo;
      return parent === undefined ? index : root(parent);
    }
    return samples
      .map(({ reader, text, replyTo }, index) => ({
        id: key(index),
        materialType,
        materialId,
        rootId: replyTo === undefined ? null : key(root(index)),
        replyToCommentId: replyTo === undefined ? null : key(replyTo),
        author: {
          id: 'reader-' + reader,
          displayName: readers[reader],
          avatarUrl: null,
          deleted: false,
        },
        text,
        createdAt: new Date(
          Date.parse(publishedAt) + (13 + index * 27) * 60000,
        ).toISOString(),
        editedAt: null,
        isPlaceholder: false,
        repliesCount: samples.filter((_, i) => i !== index && root(i) === index)
          .length,
      }))
      .reverse();
  });
}
