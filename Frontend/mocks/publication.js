import { HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';

/**
 * @template T
 * @param {string} scenario
 * @param {T | undefined} item
 */
export async function publicationResponse(scenario, item) {
  if (scenario === 'slow') {
    await delay(1500);
  }
  if (scenario === 'network-error') {
    return HttpResponse.error();
  }
  if (scenario === 'error') {
    return HttpResponse.json(
      { code: 'SERVICE_UNAVAILABLE', message: 'Сервис временно недоступен.' },
      { status: 503 },
    );
  }
  if (scenario === 'empty' || !item) {
    return HttpResponse.json(
      { code: 'NOT_FOUND', message: 'Материал не найден.' },
      { status: 404 },
    );
  }
  return HttpResponse.json(item);
}
