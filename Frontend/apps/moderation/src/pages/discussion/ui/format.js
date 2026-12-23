// Модуль format.js — форматирует значение для отображения.
// date — форматирует дату.
// Вход: iso — Iso; year — Year.
// Результат: результат операции date.
/** @param {string} iso @param {boolean} [year] */
export function date(iso, year = false) {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
    hour: '2-digit',
    minute: '2-digit',
  });
}
export const statuses = {
  visible: 'Виден',
  hidden: 'Скрыт',
  author_removed: 'Удалён автором',
};
/** @typedef {(action:import('../api/moderation.js').Action)=>void} Open */
