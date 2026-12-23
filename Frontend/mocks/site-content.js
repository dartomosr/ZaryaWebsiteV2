// Модуль site-content.js — операции раздела mocks.
import { http, HttpResponse } from 'msw/http';
import { demoDescription, faqItems } from './content-fixtures.js';
import { previewSnapshot } from './presskit-archive.js';
import { publicationResponse } from './publication.js';

// faqHandler — выдаёт тестовые вопросы и ответы.
// Вход: baseUrl — Base Url; scenario — Scenario.
// Результат: результат операции faqHandler.
/** @param {string} baseUrl @param {string} scenario */
export function faqHandler(baseUrl, scenario = 'default') {
  return http.get(new URL('faq', baseUrl).href, () => {
    if (scenario === 'empty') {
      return HttpResponse.json({ items: [] });
    }
    return publicationResponse(scenario, { items: faqItems });
  });
}

// pressKitHandler — обслуживает запрос пресс-кита.
// Вход: baseUrl — Base Url; scenario — Scenario.
// Результат: результат операции pressKitHandler.
/** @param {string} baseUrl @param {string} scenario */
export function pressKitHandler(baseUrl, scenario = 'default') {
  return http.get(new URL('presskit', baseUrl).href, () =>
    publicationResponse(scenario, {
      content: {
        gameTitle: 'ЗАРЯ: Марш Революции',
        shortDescription: 'Сюжетная пошаговая и глобальная стратегия.',
        longDescription: demoDescription,
        genre: 'Сюжетная стратегия',
        releaseStatus: 'В разработке',
        platforms: ['ПК'],
        logoMediaId: null,
        screenshotMediaIds: ['map', 'mission'],
        artMediaIds: ['eos'],
        trailerUrl: null,
        pressEmail: null,
        socialUrls: [],
      },
      media: ['eos', 'map', 'mission'].map((id) => ({
        id,
        url: new URL('images/' + id, baseUrl).href,
      })),
      zipUrl: new URL('presskit/archive/' + previewSnapshot, baseUrl).href,
    }),
  );
}
