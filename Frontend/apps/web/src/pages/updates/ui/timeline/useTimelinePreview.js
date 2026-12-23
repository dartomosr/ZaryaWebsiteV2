// Модуль useTimelinePreview.js — операции раздела timeline.
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
} from 'react';
import { useRailWheel } from './useRailWheel.js';
/** @typedef {import('../../../../entities/update/index.js').UpdateListItem} UpdateListItem */

// useTimelinePreview — управляет состоянием Timeline предпросмотр.
// Вход: items — коллекция для отображения; indexById; rail; browsing; setBrowsing.
// Результат: объект с полями aimIndex, isAiming, aimId, slide, startBrowsing, endBrowsing, stopPointer, stopWheel, finishPreview, movePointer, leavePointer, focusTick.
/**
 * @param {{
 *   items: UpdateListItem[], indexById:Map<string,number>,
 *   rail:import('react').RefObject<HTMLDivElement|null>,
 *   browsing:boolean,setBrowsing:(value:boolean)=>void
 * }} options
 */
export function useTimelinePreview({
  items,
  indexById,
  rail: railRef,
  browsing,
  setBrowsing,
}) {
  const reset = useRef(0);
  const pointer = useRef(/** @type {{x: number, y: number} | null} */ (null));
  const wheelTarget = useRef(/** @type {number | null} */ (null));

  const [aim, setAim] = useState({ id: '', visible: false, slide: false });
  // setAimId — показывает предпросмотр выбранного выпуска или скрывает его.
  // Вход: id — ключ выпуска, пустая строка снимает выбор.
  // Результат: изменение состояния предпросмотра.
  const setAimId = useCallback((/** @type {string} */ id) => {
    setAim((current) => {
      if (id === (current.visible ? current.id : '')) {
        return current;
      }
      if (!id) {
        return { ...current, visible: false };
      }
      return { id, visible: true, slide: current.visible };
    });
  }, []);
  const aimIndex = indexById.get(aim.id) ?? -1;
  const isAiming = aim.visible && aimIndex >= 0;
  const aimId = isAiming ? aim.id : '';
  // syncAimWithPointer — находит метку выпуска в текущих координатах указателя.
  // Вход: нет параметров.
  // Результат: обновление выбранной метки.
  const syncAimWithPointer = useCallback(() => {
    const scroller = railRef.current;
    if (!pointer.current || !scroller) {
      return;
    }
    const { x, y } = pointer.current;
    const mark = document.elementFromPoint(x, y)?.closest('[data-aim-id]');
    if (mark instanceof HTMLElement && scroller.contains(mark)) {
      setAimId(mark.dataset.aimId ?? '');
    } else {
      setAimId('');
    }
  }, [railRef, setAimId]);

  // Filtering can replace the tick under a stationary mouse without a scroll event.
  useLayoutEffect(() => {
    syncAimWithPointer();
  }, [items, syncAimWithPointer]);

  // Only the right label follows the tick at the scroll boundaries.
  useLayoutEffect(() => {
    const scroller = railRef.current;
    const tick = scroller?.children[aimIndex];
    if (!isAiming || !scroller || !tick) {
      return undefined;
    }
    // When the user switches from keys to the mouse, Enter must still
    // activate the visible target. Never take focus from the search field.
    if (
      pointer.current &&
      scroller.contains(document.activeElement) &&
      tick instanceof HTMLElement
    ) {
      tick.focus({ preventScroll: true });
    }
    function align() {
      if (!(tick instanceof HTMLElement) || !scroller) {
        return;
      }
      const rect = tick.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      // Keep the entire label legible on a partially exposed tick.
      const half = (tick.querySelector('strong')?.offsetHeight ?? 0) / 2;
      const y = Math.max(
        bounds.top + half,
        Math.min(center, bounds.bottom - half),
      );

      tick.style.setProperty('--label-shift', y - center + 'px');
    }
    align();
    let observer;
    if (typeof ResizeObserver === 'undefined') {
      observer = null;
    } else {
      observer = new ResizeObserver(align);
    }
    observer?.observe(scroller);
    scroller.addEventListener('scroll', align);
    window.addEventListener('resize', align);
    return () => {
      observer?.disconnect();
      scroller.removeEventListener('scroll', align);
      window.removeEventListener('resize', align);
    };
  }, [aimIndex, isAiming, items, railRef]);

  // startBrowsing — начинает просмотр выпусков на шкале.
  // Вход: нет параметров.
  // Результат: изменение режима просмотра.
  const startBrowsing = useCallback(() => {
    window.clearTimeout(reset.current);
    const scroller = railRef.current;
    scroller?.scrollTo({ top: scroller.scrollTop, behavior: 'instant' });
    setBrowsing(true);
  }, [railRef, setBrowsing]);

  // endBrowsing — завершает навигацию по шкале выпусков.
  // Вход: нет параметров.
  // Результат: изменение режима просмотра.
  const endBrowsing = useCallback(() => {
    pointer.current = null;
    wheelTarget.current = null;
    window.clearTimeout(reset.current);
    setAimId('');
    reset.current = window.setTimeout(() => {
      setBrowsing(false);
    }, 220);
  }, [setAimId, setBrowsing]);

  useEffect(() => {
    return () => {
      window.clearTimeout(reset.current);
    };
  }, []);
  useRailWheel({
    rail: railRef,
    pointer,
    wheelTarget,
    startBrowsing,
    endBrowsing,
    syncAimWithPointer,
  });
  // stopWheel — останавливает Wheel.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function stopWheel() {
    wheelTarget.current = null;
  }
  // stopPointer — останавливает Pointer.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function stopPointer() {
    pointer.current = null;
    stopWheel();
  }
  // finishPreview — завершает предпросмотр.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function finishPreview() {
    stopPointer();
    window.clearTimeout(reset.current);
    setAimId('');
    setBrowsing(false);
  }
  // focusTick — устанавливает фокус на Tick.
  // Вход: event — событие интерфейса.
  // Результат: без возвращаемого значения.
  /** @param {import('react').FocusEvent<HTMLDivElement>} event */
  function focusTick(event) {
    const tick = event.target;
    if (
      pointer.current ||
      !(tick instanceof HTMLButtonElement) ||
      !tick.matches(':focus-visible')
    ) {
      return;
    }
    wheelTarget.current = null;
    startBrowsing();
    const scroller = event.currentTarget;
    const top = tick.offsetTop;
    const bottom = top + tick.offsetHeight;
    if (
      top < scroller.scrollTop ||
      bottom > scroller.scrollTop + scroller.clientHeight
    ) {
      scroller.scrollTop =
        top - (scroller.clientHeight - tick.offsetHeight) / 2;
    }
    setAimId(tick.dataset.aimId ?? '');
  }

  // movePointer — перемещает активную позицию вслед за указателем.
  // Вход: event — событие интерфейса.
  // Результат: без возвращаемого значения.
  /** @param {import('react').PointerEvent<HTMLDivElement>} event */
  function movePointer(event) {
    if (event.pointerType === 'mouse') {
      if (!browsing || !pointer.current) {
        startBrowsing();
      }
      const tick =
        event.target instanceof Element &&
        event.target.closest('[data-aim-id]');
      setAimId(tick ? (tick.getAttribute('data-aim-id') ?? '') : '');
      pointer.current = { x: event.clientX, y: event.clientY };
    }
  }
  // leavePointer — завершает взаимодействие указателем.
  // Вход: event — событие интерфейса.
  // Результат: без возвращаемого значения.
  /** @param {import('react').PointerEvent<HTMLDivElement>} event */
  function leavePointer(event) {
    if (!pointer.current) {
      return;
    }
    pointer.current = null;
    // Mouse selection has taken over from the keyboard. Release the
    // tick on exit so Enter cannot activate a cancelled preview.
    if (event.currentTarget.contains(document.activeElement)) {
      event.currentTarget.parentElement?.focus({ preventScroll: true });
    }
    setAimId('');
  }
  return {
    aimIndex,
    isAiming,
    aimId,
    slide: aim.slide,
    startBrowsing,
    endBrowsing,
    stopPointer,
    stopWheel,
    finishPreview,
    movePointer,
    leavePointer,
    focusTick,
  };
}
