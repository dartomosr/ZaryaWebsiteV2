import { useCallback, useEffect, useRef, useState } from 'react';
import { UpdateCard } from '../../../entities/update/index.js';
import { versionInfo } from '../model/version-info.js';

/** @typedef {import('../../../entities/update/index.js').UpdateListItem} UpdateListItem */

function scrollBehavior() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 'instant'
    : 'smooth';
}

/** @param {HTMLElement} scroller @param {number} position */
function clampRailScroll(scroller, position) {
  return Math.max(
    0,
    Math.min(position, scroller.scrollHeight - scroller.clientHeight),
  );
}

/** @param {{ items: UpdateListItem[] }} props */
export function UpdatesTimeline({ items }) {
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const rail = useRef(/** @type {HTMLDivElement | null} */ (null));
  const mobile = useRef(/** @type {HTMLDivElement | null} */ (null));
  const reset = useRef(0);
  const inside = useRef(false);
  const pointer = useRef(/** @type {{x: number, y: number} | null} */ (null));
  const wheelTarget = useRef(/** @type {number | null} */ (null));
  const [activeId, setActiveId] = useState('');
  const [aim, setAim] = useState({ id: '', visible: false, slide: false });
  const setAimId = useCallback((/** @type {string} */ id) => {
    setAim((current) => {
      if (id === (current.visible ? current.id : '')) {
        return current;
      }
      return id
        ? { id, visible: true, slide: current.visible }
        : { ...current, visible: false, slide: false };
    });
  }, []);
  const [browsing, setBrowsing] = useState(false);
  /** @type {Map<string, UpdateListItem>} */
  const branchTargets = new Map();
  /** @type {Map<string, string>} */
  const oldestByBranch = new Map();
  for (const item of items) {
    const { branch, type } = versionInfo(item.version);
    // The feed is newest first, so the last available entry is the fallback start.
    oldestByBranch.set(branch, item.id);
    const target = branchTargets.get(branch);
    if (
      !target ||
      (type === 'release' && versionInfo(target.version).type !== 'release')
    ) {
      branchTargets.set(branch, item);
    }
  }
  const active = items.find(({ id }) => id === activeId) ?? items[0];
  const activeBranch = versionInfo(active.version).branch;
  const aimIndex = items.findIndex(({ id }) => id === aim.id);
  const aimId = aim.visible ? aim.id : '';
  const isAiming = aim.visible && aimIndex >= 0;

  useEffect(() => {
    const timeline = list.current;
    if (!timeline) {
      return undefined;
    }
    const entries = Array.from(timeline.children);
    let frame = 0;
    function measure() {
      const center = window.innerHeight / 2;
      let current = entries[0];
      let nearest = Infinity;
      for (const entry of entries) {
        const { top, bottom } = entry.getBoundingClientRect();
        const distance = Math.max(top - center, center - bottom, 0);
        if (distance > nearest) {
          break;
        }
        current = entry;
        nearest = distance;
      }
      setActiveId(current?.getAttribute('data-update-id') ?? '');
    }
    function schedule() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    }
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(timeline);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [items]);

  useEffect(() => {
    if (browsing) {
      return;
    }
    const scroller = rail.current;
    const mark = scroller?.querySelector('[data-reading="true"]');
    if (scroller?.clientHeight && mark instanceof HTMLElement) {
      scroller.scrollTo({
        top: mark.offsetTop - (scroller.clientHeight - mark.offsetHeight) / 2,
        behavior: scrollBehavior(),
      });
    }
    const strip = mobile.current;
    const branch = strip?.querySelector('[aria-current]');
    if (strip?.clientWidth && branch instanceof HTMLElement) {
      strip.scrollTo({
        left: branch.offsetLeft - (strip.clientWidth - branch.offsetWidth) / 2,
        behavior: scrollBehavior(),
      });
    }
  }, [active.id, activeBranch, browsing, items]);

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
    function syncAimWithPointer() {
      if (!pointer.current || !scroller) {
        return;
      }
      const { x, y } = pointer.current;
      const mark = document.elementFromPoint(x, y)?.closest('[data-aim-id]');
      setAimId(
        mark && scroller.contains(mark)
          ? (mark.getAttribute('data-aim-id') ?? '')
          : '',
      );
    }
    /** @param {WheelEvent} event */
    function scrollRail(event) {
      if (event.ctrlKey || !scroller) {
        return;
      }
      event.preventDefault();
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
    const navigation = scroller?.parentElement;
    navigation?.addEventListener('wheel', scrollRail, { passive: false });
    scroller?.addEventListener('scroll', syncAimWithPointer);
    return () => {
      navigation?.removeEventListener('wheel', scrollRail);
      scroller?.removeEventListener('scroll', syncAimWithPointer);
      window.cancelAnimationFrame(wheelFrame);
      window.clearTimeout(reset.current);
    };
  }, [setAimId]);

  function startBrowsing() {
    window.clearTimeout(reset.current);
    // Stop automatic following before the pointer starts selecting ticks.
    const scroller = rail.current;
    scroller?.scrollTo({ top: scroller.scrollTop, behavior: 'instant' });
    setBrowsing(true);
  }

  function endBrowsing() {
    wheelTarget.current = null;
    window.clearTimeout(reset.current);
    setAimId('');
    reset.current = window.setTimeout(() => {
      setBrowsing(false);
    }, 350);
  }

  /** @param {string} id */
  function jump(id) {
    pointer.current = null;
    wheelTarget.current = null;
    const entry = Array.from(list.current?.children ?? []).find(
      (node) => node.getAttribute('data-update-id') === id,
    );
    if (entry instanceof HTMLElement) {
      entry.focus({ preventScroll: true });
      entry.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    }
    window.clearTimeout(reset.current);
    setAimId('');
    setBrowsing(false);
  }

  return (
    <div className="updates-layout">
      <div
        className="updates-detail"
        aria-hidden="true"
        data-aiming={isAiming}
      >
        <div
          className="updates-detail__track"
          data-slide={aim.slide}
          style={{
            transform: `translateY(calc(50% - ${aimIndex + 0.5} * 100% / var(--updates-detail-slots)))`,
          }}
        >
          {items.map((item) => (
            <div
              key={item.id}
              className="updates-detail__mark"
              data-target={item.id === aim.id}
            >
              <span>{item.version ?? item.title}</span>
            </div>
          ))}
        </div>
      </div>
      <nav
        className="updates-rail"
        aria-label="Шкала версий"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') {
            inside.current = true;
            startBrowsing();
          }
        }}
        onPointerLeave={() => {
          inside.current = false;
          pointer.current = null;
          endBrowsing();
        }}
        onBlur={(event) => {
          if (
            !inside.current &&
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            endBrowsing();
          }
        }}
      >
        <div className="updates-rail__position">
          <span>
            На экране <strong>{activeBranch}</strong>
          </span>
          <span className="updates-rail__hint">
            Колесо: выбор · Клик: переход
          </span>
        </div>
        <div
          className="updates-rail__scroll"
          ref={rail}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse') {
              pointer.current = { x: event.clientX, y: event.clientY };
            }
          }}
          onPointerLeave={() => {
            pointer.current = null;
            setAimId('');
          }}
        >
          {items.map((item) => {
            const { branch } = versionInfo(item.version);
            const target = branchTargets.get(branch);
            const branchStart =
              target && versionInfo(target.version).type === 'release'
                ? target.id
                : oldestByBranch.get(branch);
            const isBranchMark = branchStart === item.id;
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
                aria-current={
                  isBranchMark && branch === activeBranch ? 'true' : undefined
                }
                data-aim-id={item.id}
                data-target={aimId === item.id}
                data-reading={active.id === item.id}
                onPointerEnter={() => setAimId(item.id)}
                onFocus={() => {
                  startBrowsing();
                  setAimId(item.id);
                }}
                onClick={() => jump(item.id)}
              >
                {isBranchMark ? branch : null}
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
          {[...branchTargets].map(([branch, target]) => {
            return (
              <button
                type="button"
                key={branch}
                aria-current={branch === activeBranch ? 'true' : undefined}
                onClick={() => jump(target.id)}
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
        {items.map((item) => (
          <li
            key={item.id}
            data-update-id={item.id}
            data-scale={versionInfo(item.version).type}
            tabIndex={-1}
          >
            <UpdateCard
              item={item}
              headingLevel={2}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
