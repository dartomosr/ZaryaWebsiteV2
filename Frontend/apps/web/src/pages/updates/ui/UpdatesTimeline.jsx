import {
  memo,
  useLayoutEffect,
  useMemo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { UpdateCard } from '../../../entities/update/index.js';
import { DetailedUpdate } from './DetailedUpdate.jsx';
import { scrollBehavior, useTimelineReading } from './useTimelineReading.js';
import { buildVersionScale } from '../model/version-info.js';

/** @typedef {import('../../../entities/update/index.js').UpdateListItem} UpdateListItem */

/** @param {HTMLElement} scroller @param {number} position */
function clampRailScroll(scroller, position) {
  return Math.max(
    0,
    Math.min(position, scroller.scrollHeight - scroller.clientHeight),
  );
}

/**
 * @param {{
 *   items: UpdateListItem[],
 *   marks: ReturnType<typeof buildVersionScale>['marks'],
 *   detailed: boolean,
 * }} props
 */
function Entries({ items, marks, detailed }) {
  return (
    <>
      {items.map((item, index) => (
        <li
          key={item.id}
          data-update-id={item.id}
          data-scale={marks[index].type}
          tabIndex={-1}
        >
          {detailed ? (
            <DetailedUpdate item={item} />
          ) : (
            <UpdateCard
              item={item}
              headingLevel={2}
            />
          )}
        </li>
      ))}
    </>
  );
}
const TimelineEntries = memo(Entries);
const NEIGHBOR_COUNT = 4;

/** @param {{ items: UpdateListItem[], detailed: boolean }} props */
export function UpdatesTimeline({ items, detailed }) {
  const [browsing, setBrowsing] = useState(false);
  const { list, rail, detail, mobile, activeId } = useTimelineReading(
    items,
    browsing,
    detailed,
  );
  const reset = useRef(0);
  const pointer = useRef(/** @type {{x: number, y: number} | null} */ (null));
  const wheelTarget = useRef(/** @type {number | null} */ (null));

  const [aim, setAim] = useState({ id: '', visible: false, slide: false });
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
  const { branches, marks, indexById } = useMemo(
    () => buildVersionScale(items),
    [items],
  );
  const activeIndex = indexById.get(activeId) ?? 0;
  const active = items[activeIndex];
  const activeBranch = marks[activeIndex].branch;
  const aimIndex = indexById.get(aim.id) ?? -1;
  const isAiming = aim.visible && aimIndex >= 0;
  const aimId = isAiming ? aim.id : '';
  const start = Math.max(0, aimIndex - NEIGHBOR_COUNT);

  const syncAimWithPointer = useCallback(() => {
    const scroller = rail.current;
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
  }, [rail, setAimId]);

  // Filtering can replace the tick under a stationary mouse without a scroll event.
  useLayoutEffect(() => {
    syncAimWithPointer();
  }, [items, syncAimWithPointer]);

  // Only the right label follows the tick at the scroll boundaries.
  useLayoutEffect(() => {
    const scroller = rail.current;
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
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
    observer?.observe(scroller);
    scroller.addEventListener('scroll', align);
    window.addEventListener('resize', align);
    return () => {
      observer?.disconnect();
      scroller.removeEventListener('scroll', align);
      window.removeEventListener('resize', align);
    };
  }, [aimIndex, isAiming, items, rail]);

  const startBrowsing = useCallback(() => {
    window.clearTimeout(reset.current);
    const scroller = rail.current;
    scroller?.scrollTo({ top: scroller.scrollTop, behavior: 'instant' });
    setBrowsing(true);
  }, [rail]);

  const endBrowsing = useCallback(() => {
    pointer.current = null;
    wheelTarget.current = null;
    window.clearTimeout(reset.current);
    setAimId('');
    reset.current = window.setTimeout(() => {
      setBrowsing(false);
    }, 220);
  }, [setAimId]);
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
      window.clearTimeout(reset.current);
    };
  }, [rail, startBrowsing, syncAimWithPointer, endBrowsing]);

  /** @param {import('react').KeyboardEvent<HTMLDivElement>} event */
  function navigateRail(event) {
    const tick = event.target;
    if (!(tick instanceof HTMLButtonElement)) {
      return;
    }
    let next;
    switch (event.key) {
      case 'ArrowUp':
        next = tick.previousElementSibling;
        break;
      case 'ArrowDown':
        next = tick.nextElementSibling;
        break;
      case 'Home':
        next = event.currentTarget.firstElementChild;
        break;
      case 'End':
        next = event.currentTarget.lastElementChild;
        break;
      default:
        return;
    }
    event.preventDefault();
    pointer.current = null;
    wheelTarget.current = null;
    if (next instanceof HTMLElement) {
      next.focus({ preventScroll: true });
    }
  }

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

  /** @param {string} id */
  function jump(id) {
    pointer.current = null;
    wheelTarget.current = null;
    const entry = list.current?.children[indexById.get(id) ?? -1];
    if (entry instanceof HTMLElement) {
      entry.focus({ preventScroll: true });
      entry.scrollIntoView(
        detailed
          ? { block: 'start', behavior: 'instant' }
          : { block: 'center', behavior: scrollBehavior() },
      );
    }
    window.clearTimeout(reset.current);
    setAimId('');
    setBrowsing(false);
  }

  return (
    <>
      <div
        ref={detail}
        className="updates-detail"
        aria-hidden="true"
        data-aiming={isAiming}
      >
        <div className="updates-detail__window">
          <div
            className="updates-detail__track"
            data-slide={aim.slide}
          >
            {aimIndex >= 0 &&
              items
                .slice(start, aimIndex + NEIGHBOR_COUNT + 1)
                .map((item, i) => {
                  const offset = start + i - aimIndex;
                  return (
                    <div
                      key={item.id}
                      className="updates-detail__mark"
                      data-center={offset === 0}
                      data-reading={item.id === active.id}
                      style={{ transform: 'translateY(' + offset * 100 + '%)' }}
                    >
                      <span>{item.version ?? item.title}</span>
                    </div>
                  );
                })}
          </div>
          {aimIndex >= 0 && (
            <div className="updates-detail__focus">
              <span>{items[aimIndex].version ?? items[aimIndex].title}</span>
            </div>
          )}
        </div>
      </div>
      <nav
        className="updates-rail"
        aria-label="Шкала версий"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            endBrowsing();
            event.currentTarget.focus({ preventScroll: true });
          }
        }}
        tabIndex={-1}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') {
            startBrowsing();
          }
        }}
        onPointerLeave={(event) => {
          if (!event.currentTarget.querySelector('button:focus-visible')) {
            endBrowsing();
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            endBrowsing();
          }
        }}
      >
        <div className="updates-rail__position">
          <span>На экране</span>
          <strong>{active.version ?? active.title}</strong>
          <span className="updates-rail__hint">Колесо для выбора</span>
        </div>
        <div
          className="updates-rail__scroll"
          ref={rail}
          onKeyDown={navigateRail}
          onFocus={focusTick}
          onPointerDown={() => {
            wheelTarget.current = null;
          }}
          onPointerMove={(event) => {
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
          }}
          onPointerLeave={(event) => {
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
          }}
        >
          {items.map((item, index) => {
            const { branch, isBranchMark } = marks[index];
            const label = item.version ?? item.title;
            return (
              <button
                type="button"
                key={item.id}
                className={
                  isBranchMark
                    ? 'updates-rail__tick updates-rail__tick--branch'
                    : 'updates-rail__tick'
                }
                aria-label={
                  isBranchMark
                    ? `Ветка ${branch}: перейти к ${label}`
                    : `Перейти к версии ${label}`
                }
                aria-current={active.id === item.id ? 'true' : undefined}
                tabIndex={item.id === (aimId || active.id) ? 0 : -1}
                data-aim-id={item.id}
                data-target={aimId === item.id}
                data-reading={active.id === item.id}
                onClick={() => jump(item.id)}
              >
                {isBranchMark && <span>{branch}</span>}
                {aimId === item.id && <strong>{label}</strong>}
              </button>
            );
          })}
        </div>
      </nav>
      <nav
        className="updates-strip"
        aria-label="Переход по веткам"
      >
        <div
          className="updates-strip__scroll"
          ref={mobile}
        >
          {[...branches].map(([branch, index]) => {
            return (
              <button
                type="button"
                key={branch}
                aria-current={branch === activeBranch ? 'true' : undefined}
                onClick={() => jump(items[index].id)}
              >
                {branch}
              </button>
            );
          })}
        </div>
      </nav>
      <ol
        className="updates-timeline"
        ref={list}
        data-aiming={isAiming}
        aria-label="Опубликованные обновления"
        role="list"
      >
        <TimelineEntries
          detailed={detailed}
          items={items}
          marks={marks}
        />
      </ol>
    </>
  );
}
