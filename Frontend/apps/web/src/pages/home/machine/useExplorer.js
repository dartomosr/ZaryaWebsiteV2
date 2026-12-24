import { useEffect, useMemo, useRef, useState } from 'react';
import {
  arrange,
  focusPanel,
  overview,
  project,
  zoomAt,
  invert,
} from './camera.js';
import { territory } from './relief.js';
/** @typedef {import('./camera.js').Camera} Camera */
/** @typedef {import('./camera.js').Panel} Panel */
/** @typedef {import('./camera.js').Point} Point */
/** @typedef {import('./atlas.js').Entry} Entry */
/** @typedef {import('react').PointerEvent<HTMLElement>} Pointer */

function initial() {
  return {
    space: 0,
    cameras: [overview, overview],
    panels: /** @type {Panel[][]} */ ([[], []]),
    active: '',
  };
}
// Состояние живёт только до перезагрузки вкладки.
let saved = initial();
/** @type {ReturnType<typeof initial>[]} */
const trail = [];
/** @param {Point[]} points */
function gesture([a, b = a]) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}
/** @param {import('./camera.js').Size} size */
export function useExplorer(size) {
  const [state, setState] = useState(saved);
  const [camera, setCamera] = useState(saved.cameras[saved.space]);
  const [hover, setHover] = useState('');
  const [warning, warn] = useState(false);
  const [phase, setPhase] = useState('');
  const motion = useRef(0);
  const inputFrame = useRef(0);
  const reset = useRef(0);
  const switching = useRef(0);
  const lastWheel = useRef(0);
  const threshold = useRef(false);
  const lastExplored = useRef(/** @type {Camera|null} */ (null));
  const freshPinch = useRef(false);
  const pointers = useRef(/** @type {Map<number,Point>} */ (new Map()));
  const tap = useRef(/** @type {Point|null} */ (null));
  const current = useRef(camera);
  const { space } = state;
  const view = useMemo(() => project(camera, size), [camera, size]);
  const reduced = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(
    () => () => {
      cancelAnimationFrame(motion.current);
      cancelAnimationFrame(inputFrame.current);
      window.clearTimeout(reset.current);
      window.clearTimeout(switching.current);
    },
    [],
  );
  /** @param {Camera} next @param {boolean} [batch] */
  function display(next, batch = false) {
    const before = current.current;
    if (
      before.x === next.x &&
      before.y === next.y &&
      before.zoom === next.zoom
    ) {
      return;
    }
    current.current = next;
    if (!batch) {
      setCamera(next);
      return;
    }
    // Учитываем каждую дельту жеста, но обновляем React один раз за кадр.
    if (!inputFrame.current) {
      inputFrame.current = requestAnimationFrame(() => {
        inputFrame.current = 0;
        setCamera(current.current);
      });
    }
  }
  /** @param {Camera} next @param {'animate'|'instant'|'gesture'} mode */
  function move(next, mode) {
    cancelAnimationFrame(motion.current);
    const cameras = [...saved.cameras];
    cameras[saved.space] = next;
    saved = { ...saved, cameras };
    if (mode !== 'gesture' && inputFrame.current) {
      cancelAnimationFrame(inputFrame.current);
      inputFrame.current = 0;
      setCamera(current.current);
    }
    if (mode !== 'animate' || reduced()) {
      display(next, mode === 'gesture');
      return;
    }
    const start = current.current;
    const time = performance.now();
    /** @param {number} now */
    function frame(now) {
      const t = 1 - (1 - Math.min(1, Math.max(0, (now - time) / 490))) ** 3;
      display({
        x: start.x + (next.x - start.x) * t,
        y: start.y + (next.y - start.y) * t,
        zoom: start.zoom + (next.zoom - start.zoom) * t,
      });
      if (t < 1) {
        motion.current = requestAnimationFrame(frame);
      }
    }
    motion.current = requestAnimationFrame(frame);
  }
  function clearWarning() {
    threshold.current = false;
    warn(false);
    window.clearTimeout(reset.current);
  }
  /** @param {ReturnType<typeof initial>} next @param {boolean} [remember] */
  function visit(next, remember = true) {
    if (switching.current) {
      return;
    }
    setHover('');
    lastExplored.current = null;
    clearWarning();
    if (remember) {
      trail.push(structuredClone(saved));
      if (trail.length > 40) {
        trail.shift();
      }
    }
    const change = next.space !== saved.space;
    function commit() {
      saved = next;
      setState(next);
      move(next.cameras[next.space], change ? 'instant' : 'animate');
    }
    if (!change || reduced()) {
      commit();
      return;
    }
    setPhase('depart');
    switching.current = window.setTimeout(() => {
      commit();
      setPhase('arrive');
      switching.current = window.setTimeout(() => {
        setPhase('');
        switching.current = 0;
      }, 430);
    }, 310);
  }
  /** @param {number} target @param {Camera} [dest] */
  function go(target, dest) {
    const next = structuredClone(saved);
    next.space = target;
    next.active = '';
    if (dest) {
      next.cameras[target] = dest;
    }
    visit(next);
  }
  /** @param {Entry} node */
  function select(node) {
    const next = structuredClone(saved);
    next.space = node.space;
    next.active = node.key;
    const list = next.panels[node.space];
    let panel = list.find((p) => p.key === node.key);
    if (!panel) {
      panel = arrange(node, list, size);
      list.push(panel);
    }
    next.cameras[node.space] = focusPanel(panel, size);
    visit(next);
  }
  /** @param {string} key */
  function dismiss(key) {
    const next = structuredClone(saved);
    next.panels[space] = next.panels[space].filter((p) => p.key !== key);
    if (next.active === key) {
      next.active = '';
    }
    saved = next;
    setState(next);
  }
  /** @param {number} factor @param {Point} [at] @param {boolean} [intent] @param {Point} [to] @param {boolean} [batch] */
  function zoom(
    factor,
    at = { x: size.width / 2, y: size.height / 2 },
    intent = true,
    to,
    batch = false,
  ) {
    if (switching.current) {
      return;
    }
    const before = current.current;
    if (factor < 1 && before.zoom <= 1.001) {
      if (threshold.current && intent) {
        const next = structuredClone(saved);
        next.cameras[space] = lastExplored.current ?? before;
        next.space = 1 - space;
        next.active = '';
        visit(next);
        return;
      }
      threshold.current = true;
      warn(true);
      window.clearTimeout(reset.current);
      reset.current = window.setTimeout(clearWarning, 2300);
      return;
    }
    clearWarning();
    setHover('');
    const next = zoomAt(before, size, factor, at, to);
    // Сохраняем масштаб исследования перед выходом за пределы обзора.
    lastExplored.current = next.zoom === 1 && before.zoom > 1 ? before : null;
    move(next, batch ? 'gesture' : 'instant');
  }
  /** @param {WheelEvent} event @param {DOMRect} rect */
  function wheel(event, rect) {
    if (event.deltaY === 0) {
      return;
    }
    const now = performance.now();
    const intent = now - lastWheel.current > 190;
    lastWheel.current = now;
    const delta = event.deltaY * (event.deltaMode ? 22 : 1);
    zoom(
      Math.exp(-Math.sign(delta) * Math.min(0.3, Math.abs(delta) * 0.002)),
      { x: event.clientX - rect.x, y: event.clientY - rect.y },
      intent,
      undefined,
      true,
    );
  }
  /** @param {Pointer} event */
  function position(event) {
    const r = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  }
  /** @param {Pointer} event */
  function down(event) {
    if (event.button !== 0 || switching.current || pointers.current.size >= 2) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = position(event);
    tap.current = pointers.current.size ? null : p;
    pointers.current.set(event.pointerId, p);
    freshPinch.current = pointers.current.size === 2;
  }
  /** @param {Pointer} event */
  function drag(event) {
    const p = position(event);
    const points = pointers.current;
    if (!points.has(event.pointerId)) {
      if (event.pointerType === 'mouse' && !space) {
        setHover(territory(invert(p, view))?.key ?? '');
      }
      return;
    }
    if (
      tap.current &&
      Math.hypot(p.x - tap.current.x, p.y - tap.current.y) < 4
    ) {
      return;
    }
    tap.current = null;
    const before = gesture([...points.values()]);
    points.set(event.pointerId, p);
    const after = gesture([...points.values()]);
    const pinch = before.distance > 0;
    zoom(
      pinch ? after.distance / before.distance : 1,
      before,
      pinch && freshPinch.current,
      after,
      true,
    );
    if (pinch && after.distance < before.distance) {
      freshPinch.current = false;
    }
  }
  /** @param {Pointer} event */
  function release(event) {
    if (!pointers.current.delete(event.pointerId)) {
      return;
    }
    if (!space && tap.current && event.type === 'pointerup') {
      const item = territory(invert(position(event), view));
      if (item) {
        select(item);
      }
    }
    tap.current = null;
  }
  /** @param {import('react').KeyboardEvent} event */
  function keys(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const offsets = /** @type {Record<string,number[]>} */ ({
      ArrowLeft: [85, 0],
      ArrowRight: [-85, 0],
      ArrowUp: [0, 85],
      ArrowDown: [0, -85],
    });
    const shift = offsets[event.key];
    if (shift) {
      zoom(1, { x: 0, y: 0 }, false, { x: shift[0], y: shift[1] });
    } else if (['+', '='].includes(event.key)) {
      zoom(1.3);
    } else if (event.key === '-') {
      zoom(0.77, undefined, !event.repeat);
    } else if (event.key === 'Home') {
      go(space, overview);
    } else {
      return;
    }
    event.preventDefault();
  }
  return {
    space,
    view,
    hover,
    setHover,
    warning,
    phase,
    zoom,
    wheel,
    keys,
    go,
    select,
    dismiss,
    panels: state.panels[space],
    active: state.active,
    canBack: trail.length > 0,
    back() {
      if (!switching.current) {
        const previous = trail.pop();
        if (previous) {
          visit(previous, false);
        }
      }
    },
    surface: {
      onPointerDown: down,
      onPointerMove: drag,
      onPointerUp: release,
      onPointerCancel: release,
      onPointerLeave: () => setHover(''),
    },
  };
}
