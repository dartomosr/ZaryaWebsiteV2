// Модуль useRailWheel.js — операции раздела timeline.
import { useEffect } from 'react';
import { scrollBehavior } from './useTimelineReading.js';
// clampRailScroll — ограничивает смещение шкалы допустимым диапазоном.
// Вход: scroller — Scroller; position — Position.
// Результат: результат операции clampRailScroll.
/** @param {HTMLElement} scroller @param {number} position */
function clampRailScroll(scroller, position) {
  return Math.max(
    0,
    Math.min(position, scroller.scrollHeight - scroller.clientHeight),
  );
}

// useRailWheel — управляет состоянием Rail Wheel.
// Вход: rail; pointer; wheelTarget; startBrowsing; endBrowsing; syncAimWithPointer.
// Результат: без возвращаемого значения.
/**
 * @param {{
 *   rail:import('react').RefObject<HTMLDivElement|null>,
 *   pointer:import('react').RefObject<{x:number,y:number}|null>,
 *   wheelTarget:import('react').RefObject<number|null>,
 *   startBrowsing:()=>void, endBrowsing:()=>void, syncAimWithPointer:()=>void
 * }} options
 */
export function useRailWheel({
  rail,
  pointer,
  wheelTarget,
  startBrowsing,
  endBrowsing,
  syncAimWithPointer,
}) {
  useEffect(() => {
    const scroller = rail.current;
    let wheelFrame = 0;
    /** @param {number} time */
    function advanceWheel(time) {
      wheelFrame = 0;
      if (!scroller || wheelTarget.current === null) {
        return;
      }
      // The archive or viewport can shrink while an animated wheel event is in flight.
      const target = clampRailScroll(scroller, wheelTarget.current);
      wheelTarget.current = target;
      const distance = target - scroller.scrollTop;
      if (Math.abs(distance) < 2) {
        scroller.scrollTop = target;
        wheelTarget.current = null;
        return;
      }
      const step =
        Math.abs(distance) *
        (1 - Math.exp(-Math.max(8, time - lastFrame) / 65));
      scroller.scrollTop += Math.sign(distance) * Math.max(1, step);
      lastFrame = time;
      wheelFrame = window.requestAnimationFrame(advanceWheel);
    }
    let lastFrame = 0;
    /** @param {WheelEvent} event */
    function scrollRail(event) {
      if (event.ctrlKey || !scroller) {
        return;
      }
      event.preventDefault();
      if (!pointer.current) {
        startBrowsing();
        pointer.current = { x: event.clientX, y: event.clientY };
        syncAimWithPointer();
      }
      const wheelUnits = [1, 16, scroller.clientHeight];
      const unit = wheelUnits[event.deltaMode] ?? 1;
      const step = event.deltaY * unit * 0.7;
      const destination = clampRailScroll(
        scroller,
        (wheelTarget.current ?? scroller.scrollTop) + step,
      );
      if (scrollBehavior() === 'instant') {
        wheelTarget.current = null;
        scroller.scrollTop = destination;
        syncAimWithPointer();
        return;
      }
      wheelTarget.current = destination;
      if (!wheelFrame) {
        lastFrame = performance.now();
        wheelFrame = window.requestAnimationFrame(advanceWheel);
      }
    }
    function cancelAim(/** @type {KeyboardEvent} */ event) {
      if (event.key === 'Escape' && pointer.current) {
        endBrowsing();
      }
    }
    document.addEventListener('keydown', cancelAim);
    const navigation = scroller?.parentElement;
    navigation?.addEventListener('wheel', scrollRail, { passive: false });
    scroller?.addEventListener('scroll', syncAimWithPointer);
    window.addEventListener('resize', syncAimWithPointer);
    return () => {
      document.removeEventListener('keydown', cancelAim);
      navigation?.removeEventListener('wheel', scrollRail);
      scroller?.removeEventListener('scroll', syncAimWithPointer);
      window.removeEventListener('resize', syncAimWithPointer);
      window.cancelAnimationFrame(wheelFrame);
    };
  }, [
    rail,
    pointer,
    wheelTarget,
    startBrowsing,
    syncAimWithPointer,
    endBrowsing,
  ]);
}
