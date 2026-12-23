// Модуль useUpdateView.js — операции раздела model.
import { useState } from 'react';
const viewKey = 'zarya.updates.view';

// readDetailedView — считывает Detailed вид отображения.
// Вход: нет параметров.
// Результат: результат операции readDetailedView.
function readDetailedView() {
  try {
    return localStorage.getItem(viewKey) === 'detailed';
  } catch {
    return false;
  }
}

// useUpdateView — управляет состоянием версию игры вид отображения.
// Вход: нет параметров.
// Результат: объект с полями detailed, changeView.
export function useUpdateView() {
  const [detailed, setDetailed] = useState(readDetailedView);
  // changeView — изменяет вид отображения.
  // Вход: value — проверяемое значение.
  // Результат: без возвращаемого значения.
  /** @param {boolean} value */
  function changeView(value) {
    setDetailed(value);
    try {
      localStorage.setItem(viewKey, value ? 'detailed' : 'compact');
    } catch {
      // The view still works when browser storage is disabled.
    }
  }

  return { detailed, changeView };
}
