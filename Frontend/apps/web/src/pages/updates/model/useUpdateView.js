import { useState } from 'react';
const viewKey = 'zarya.updates.view';

function readDetailedView() {
  try {
    return localStorage.getItem(viewKey) === 'detailed';
  } catch {
    return false;
  }
}

export function useUpdateView() {
  const [detailed, setDetailed] = useState(readDetailedView);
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
