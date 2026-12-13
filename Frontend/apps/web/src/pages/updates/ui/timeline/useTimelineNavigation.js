import { useLayoutEffect, useRef } from 'react';
import { scrollBehavior } from './useTimelineReading.js';

/** @param {string} key @param {HTMLElement} tick @param {HTMLElement} rail */
export function railDestination(key, tick, rail) {
  switch (key) {
    case 'ArrowUp':
      return tick.previousElementSibling;
    case 'ArrowDown':
      return tick.nextElementSibling;
    case 'Home':
      return rail.firstElementChild;
    case 'End':
      return rail.lastElementChild;
    default:
      return undefined;
  }
}

/**
 * @param {{
 *   list:import('react').RefObject<HTMLOListElement|null>,
 *   indexById:Map<string,number>,detailed:boolean, restoreId?:string,
 *   stopPointer:()=>void, finishPreview:()=>void
 * }} options
 */
export function useTimelineNavigation({
  list,
  indexById,
  detailed,
  restoreId,
  stopPointer,
  finishPreview,
}) {
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!restoreId || restored.current) {
      return;
    }
    const entry = list.current?.children[indexById.get(restoreId) ?? -1];
    if (entry instanceof HTMLElement) {
      restored.current = true;
      entry.focus({ preventScroll: true });
      entry.scrollIntoView?.({
        block: detailed ? 'start' : 'center',
        behavior: 'instant',
      });
    }
  }, [restoreId, indexById, detailed, list]);
  /** @param {import('react').KeyboardEvent<HTMLDivElement>} event */
  function navigateRail(event) {
    const tick = event.target;
    if (!(tick instanceof HTMLButtonElement)) {
      return;
    }

    const next = railDestination(event.key, tick, event.currentTarget);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    stopPointer();
    if (next instanceof HTMLElement) {
      next.focus({ preventScroll: true });
    }
  }

  /** @param {string} id */
  function jump(id) {
    const entry = list.current?.children[indexById.get(id) ?? -1];
    if (entry instanceof HTMLElement) {
      entry.focus({ preventScroll: true });
      entry.scrollIntoView(
        detailed
          ? { block: 'start', behavior: 'instant' }
          : { block: 'center', behavior: scrollBehavior() },
      );
    }

    finishPreview();
  }
  return { navigateRail, jump };
}
