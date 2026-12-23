// Модуль useUpdateFilters.js — операции раздела model.
import { startTransition, useOptimistic } from 'react';
import { useSearchParams } from 'react-router';
import { sectionTitles } from '../../../entities/update/index.js';
const topicsByKey = new Map(Object.entries(sectionTitles));
/** @type {Map<string,string>} */
const topicKeys = new Map([...topicsByKey].map(([key, title]) => [title, key]));
const titles = [...topicsByKey.values()];

// useUpdateFilters — управляет состоянием версию игры условия отбора.
// Вход: нет параметров.
// Результат: объект с полями input, search, scale, topic, titles, filtered, setSearch, setScale, setTopic, reset.
export function useUpdateFilters() {
  const [params, setParams] = useSearchParams();
  const scale = params.get('scale') === 'release' ? 'release' : 'all';
  const topic = topicsByKey.get(params.get('topic') ?? '') ?? '';
  const search = params.get('q') ?? '';
  // Router navigation can lag behind successive keystrokes in a controlled input.
  const [input, setInput] = useOptimistic(search);

  // changeFilters — изменяет условия отбора.
  // Вход: changes — набор правок.
  // Результат: без возвращаемого значения.
  /** @param {{q?: string, scale?: string, topic?: string}} changes */
  function changeFilters(changes) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
    }
    startTransition(() => {
      if (changes.q !== undefined) {
        setInput(changes.q);
      }
      setParams(next, { replace: true });
    });
  }

  const filtered = Boolean(search || topic || scale !== 'all');

  return {
    input,
    search,
    scale,
    topic,
    titles,
    filtered,
    // setSearch — устанавливает поисковый запрос.
    // Вход: q — Q.
    // Результат: без возвращаемого значения.
    /** @param {string} q */
    setSearch(q) {
      changeFilters({ q });
    },
    // setScale — устанавливает Scale.
    // Вход: value — проверяемое значение.
    // Результат: без возвращаемого значения.
    /** @param {string} value */
    setScale(value) {
      changeFilters({ scale: value === 'all' ? '' : value });
    },
    // setTopic — устанавливает раздел выпуска.
    // Вход: title — заголовок материала.
    // Результат: без возвращаемого значения.
    /** @param {string} title */
    setTopic(title) {
      changeFilters({ topic: topicKeys.get(title) ?? '' });
    },
    // reset — восстанавливает начальные значения.
    // Вход: нет параметров.
    // Результат: без возвращаемого значения.
    reset() {
      changeFilters({ scale: '', topic: '', q: '' });
    },
  };
}
