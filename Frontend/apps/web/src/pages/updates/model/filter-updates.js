// Модуль filter-updates.js — операции раздела model.
import { versionInfo } from './version-info.js';

// filterUpdates — отбирает выпуски по выбранным критериям.
// Вход: items — набор записей; search — поисковый запрос; scale — Scale.
// Результат: результат операции filterUpdates.
/**
 * @param {import('../../../entities/update/index.js').UpdateListItem[]} items
 * @param {string} search
 * @param {string} scale
 */
export function filterUpdates(items, search, scale) {
  const query = search.trim().toLocaleLowerCase('ru');
  if (!query && scale === 'all') {
    return items;
  }

  /** @type {string[]} */
  const versions = [];
  /** @type {string[]} */
  const terms = [];
  for (const word of query.match(/\S+/g) ?? []) {
    const { number } = versionInfo(word);
    if (number) {
      versions.push(number);
    } else {
      terms.push(word);
    }
  }

  return items.filter((item) => {
    const { type, number, branch } = versionInfo(item.version);
    if (scale !== 'all' && type !== scale) {
      return false;
    }
    if (versions.some((value) => value !== number && value !== branch)) {
      return false;
    }
    if (!terms.length) {
      return true;
    }
    const text = [item.version, item.title, item.summary]
      .join(' ')
      .toLocaleLowerCase('ru');
    return terms.every((term) => text.includes(term));
  });
}
