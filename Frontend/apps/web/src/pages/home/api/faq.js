// Модуль faq.js — операции раздела api.
import {
  fetchPublicationJson,
  isRecord,
  isText,
  LOAD_ERROR,
  readPublicationJson,
  uniquePublications,
} from '../../../shared/api/publication.js';
import { apiBaseUrl } from '../../../shared/config/index.js';

// getFaq — получает Faq.
// Вход: signal — сигнал отмены загрузки.
// Результат: Promise — результат операции getFaq.
/** @param {AbortSignal} signal */
export async function getFaq(signal) {
  const response = await fetchPublicationJson(
    new URL('faq', apiBaseUrl()),
    signal,
  );
  if (response.status === 404) {
    return [];
  }
  const result = await readPublicationJson(response);
  if (!isRecord(result) || !Array.isArray(result.items)) {
    throw new Error(LOAD_ERROR);
  }
  const items = result.items.map(readFaqItem);
  return uniquePublications(items.sort((a, b) => a.order - b.order));
}

// readFaqItem — считывает Faq элемент списка.
// Вход: value — проверяемое значение.
// Результат: объект с полями id, question, answerMarkdown, order.
/** @param {unknown} value */
function readFaqItem(value) {
  if (!isRecord(value)) {
    throw new Error(LOAD_ERROR);
  }
  const { id, question, answerMarkdown, order } = value;
  if (
    !isText(id) ||
    !isText(question) ||
    !isText(answerMarkdown) ||
    typeof order !== 'number' ||
    !Number.isInteger(order) ||
    order < 0
  ) {
    throw new Error(LOAD_ERROR);
  }
  return { id, question, answerMarkdown, order };
}
