// Модуль useTimelineReading.js — операции раздела timeline.
import { useEffect, useRef, useState } from 'react';

// scrollBehavior — выбирает режим прокрутки.
// Вход: нет параметров.
// Результат: результат операции scrollBehavior.
export function scrollBehavior() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 'instant';
  }

  return 'smooth';
}

// readingIndex — определяет индекс читаемого выпуска.
// Вход: entries — список элементов; center — Center.
// Результат: результат операции readingIndex.
// Card heights vary. Locate the first bottom below the reading line, then check
// the gap above that card. Only logarithmically many DOM reads are needed.
/** @param {HTMLCollection} entries @param {number} center */
function readingIndex(entries, center) {
  let low = 0;
  let high = entries.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (entries[mid].getBoundingClientRect().bottom < center) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  if (low > 0) {
    const gap = entries[low].getBoundingClientRect().top - center;
    if (
      gap > 0 &&
      gap > center - entries[low - 1].getBoundingClientRect().bottom
    ) {
      return low - 1;
    }
  }
  return low;
}

// useTimelineReading — управляет состоянием Timeline Reading.
// Вход: items — набор записей; browsing — Browsing; detailed — Detailed.
// Результат: объект с полями list, rail, detail, mobile, activeId.
/**
 * @param {import('../../../../entities/update/index.js').UpdateListItem[]} items
 * @param {boolean} browsing
 * @param {boolean} detailed
 */
export function useTimelineReading(items, browsing, detailed) {
  const list = useRef(/** @type {HTMLOListElement|null} */ (null));
  const rail = useRef(/** @type {HTMLDivElement|null} */ (null));
  const mobile = useRef(/** @type {HTMLDivElement|null} */ (null));
  const detail = useRef(/** @type {HTMLDivElement|null} */ (null));
  const [activeId, setActiveId] = useState('');

  useEffect(() => {
    const timeline = list.current;
    const nav = rail.current?.parentElement;
    const indicator = detail.current;
    if (!timeline || !nav || !indicator) {
      return undefined;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const center = window.innerHeight / 2;
      // Detailed jumps align the heading near the top, even on short patches.
      const readingLine = detailed ? Math.min(center, 160) : center;
      const index = readingIndex(timeline.children, readingLine);
      let current = timeline.children[index];
      // Near the footer several targets share the same final scroll position.
      const focused = document.activeElement;
      if (focused?.parentElement === timeline) {
        const { top, bottom } = focused.getBoundingClientRect();
        if (
          top >= 0 &&
          bottom <= window.innerHeight &&
          timeline.getBoundingClientRect().bottom <= window.innerHeight + 1
        ) {
          current = focused;
        }
      }
      setActiveId(current?.getAttribute('data-update-id') ?? '');
      // Center the vernier within the part between the page header and footer.
      if (nav.clientHeight) {
        const inset = parseFloat(getComputedStyle(nav).top) || 0;
        const { top, bottom } = nav.getBoundingClientRect();
        const hiddenBottom = Math.max(0, bottom - window.innerHeight + inset);
        const hiddenTop = Math.max(0, inset - top);
        nav.style.paddingTop = hiddenTop + 'px';
        nav.style.paddingBottom = hiddenBottom + 'px';
        indicator.style.setProperty('--hidden-top', hiddenTop + 'px');
        indicator.style.setProperty('--hidden-bottom', hiddenBottom + 'px');
      }
    };
    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(measure);
      }
    };
    let observer;
    if (typeof ResizeObserver === 'undefined') {
      observer = null;
    } else {
      observer = new ResizeObserver(schedule);
    }
    observer?.observe(timeline);
    timeline.addEventListener('focusin', schedule);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer?.disconnect();
      timeline.removeEventListener('focusin', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [items, detailed]);

  useEffect(() => {
    const scroller = rail.current;
    const strip = mobile.current;
    if (browsing || !scroller || !strip) {
      return undefined;
    }
    const follow = () => {
      if (scroller.clientHeight) {
        const mark = scroller.querySelector('[aria-current]');
        if (mark instanceof HTMLElement) {
          scroller.scrollTo({
            top:
              mark.offsetTop - (scroller.clientHeight - mark.offsetHeight) / 2,
            behavior: scrollBehavior(),
          });
        }
      }
      if (strip.clientWidth) {
        const branch = strip.querySelector('[aria-current]');
        if (branch instanceof HTMLElement) {
          strip.scrollTo({
            left:
              branch.offsetLeft - (strip.clientWidth - branch.offsetWidth) / 2,
            behavior: scrollBehavior(),
          });
        }
      }
    };
    follow();
    let observer;
    if (typeof ResizeObserver === 'undefined') {
      observer = null;
    } else {
      observer = new ResizeObserver(follow);
    }
    observer?.observe(scroller);
    observer?.observe(strip);
    return () => {
      observer?.disconnect();
    };
  }, [activeId, browsing, items]);
  return { list, rail, detail, mobile, activeId };
}
