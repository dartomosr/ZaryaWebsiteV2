import {
  memo,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createProjection } from './projection.js';
import { entries, hubs, lookup, names, zones } from './atlas.js';
import { screen, overview, readingZoom, clamp, fit } from './camera.js';
import { useExplorer } from './useExplorer.js';
import './machine.css';

/** @typedef {ReturnType<typeof useExplorer>} Explorer */

/** @param {{name:string}} props */
function SealIcon({ name }) {
  const icons = /** @type {Record<string,string>} */ ({
    star: 'M20 2 24 14 37 14 27 22 31 35 20 27 9 35 13 22 3 14 16 14Z M20 11V24L12 30M20 24 28 30',
    sun: 'M2 25H38 M6 30H34 M13 35H27 M10 24A10 10 0 0 1 30 24 M20 4V11 M6 10 11 15 M34 10 29 15 M2 18 7 20 M38 18 33 20',
    fist: 'M8 22V10H14V6H20V4H26V8H32V22L27 29V36H14V29Z M14 10V17M20 6V16M26 8V17M8 18H23V22L17 24V28M14 31H27',
    gear: 'M20 2 37 12V28L20 38 3 28V12Z M3 12 20 22 37 12M20 22V38 M11 7 28 17V33 M28 7 11 17V33',
    point: 'M20 3 37 20 20 37 3 20Z M20 13 27 20 20 27 13 20Z',
  });
  return (
    <svg
      viewBox="0 0 40 40"
      width="32"
      height="32"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}

const Seal = memo(SealIcon);

/** @param {{explorer:Explorer}} props */
function Objects({ explorer }) {
  const { view, space, active, panels, hover } = explorer;

  const zoom = view.scale / fit(view);
  const detailed = zoom > 1.42;
  // Описания фиксированной ширины сворачиваются до пересечения при отдалении.
  const open = zoom >= readingZoom(view) * (panels.length > 1 ? 0.97 : 0.78);
  /** @param {import('./atlas.js').Point} p */
  function style(p) {
    const { x, y } = screen(p, view);
    return { left: x, top: y };
  }
  return (
    <>
      {entries
        .filter((item) => item.space === space)
        .map((item) => {
          const { key, force, color } = item;
          const highlighted = hover === key || active === key;
          const small = !force && !space;
          if (small && !detailed && key !== 'eos') {
            return null;
          }
          const mini = view.scale < 0.64;
          return (
            <button
              key={key}
              type="button"
              className={
                'wm-node ' +
                (force ? 'zone' : smallClass(small)) +
                (highlighted ? ' selected' : '') +
                (mini ? ' mini' : '')
              }
              style={{ ...style(item), color }}
              aria-label={item.title}
              tabIndex={-1}
              onPointerEnter={() => {
                if (force) {
                  explorer.setHover(key);
                }
              }}
              onPointerLeave={() => explorer.setHover('')}
              onClick={() => explorer.select(item)}
            >
              {force ? (
                <span className="wm-insignia">
                  <Seal name={item.sign} />
                </span>
              ) : (
                <span className="wm-badge" />
              )}
              <span className="wm-name">{item.title}</span>
              {force && hover === key && (
                <span className="wm-tag">
                  <Seal name={item.sign} />
                  {force}
                </span>
              )}
            </button>
          );
        })}
      {space === 1 &&
        hubs.map((hub) => (
          <button
            type="button"
            key={hub.title}
            className="wm-hub"
            tabIndex={-1}
            style={{
              ...style(hub),
              color: hub.color,
              ...{ '--hub': clamp(view.scale * 105, 34, 136) + 'px' },
            }}
            onClick={() =>
              explorer.go(1, {
                ...hub,
                zoom: Math.min(
                  1.65,
                  view.width / 520 / fit(view),
                  view.height / 540 / fit(view),
                ),
              })
            }
          >
            <i
              aria-hidden="true"
              className="wm-orbit"
            />
            <Seal name={hub.sign} />
            <span>{hub.title}</span>
          </button>
        ))}
      {panels.map((panel) => {
        const node = lookup(panel.key);
        const point = screen(panel, view),
          origin = screen(node, view);
        const { x, y } = point;
        const visible = x > 0 && x < view.width && y > 0 && y < view.height;
        if (!open) {
          return (
            <button
              key={node.key}
              type="button"
              className="wm-pin"
              tabIndex={visible ? 0 : -1}
              style={{ left: x, top: y }}
              onClick={() => explorer.select(node)}
            >
              ◈ {node.title}
            </button>
          );
        }
        return (
          <div
            key={node.key}
            className="wm-anchor"
            style={{
              left: x,
              top: y,
              color: node.color,
              zIndex: node.key === active ? 5 : 3,
            }}
          >
            <svg
              className="wm-wire"
              aria-hidden="true"
            >
              <path
                d={`M0 0 H${(origin.x - x) * 0.62} L${origin.x - x} ${origin.y - y}`}
              />
            </svg>
            <article
              className="wm-sheet"
              inert={!visible}
              aria-label={node.title}
            >
              <header>
                <Seal name={node.sign} />
                <span>{node.force || node.group}</span>
                <button
                  type="button"
                  aria-label={'Скрыть ' + node.title}
                  onClick={() => explorer.dismiss(node.key)}
                >
                  ×
                </button>
              </header>
              <h3>{node.title}</h3>
              <p>{node.body}</p>
              <footer>
                {node.links.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => explorer.select(lookup(id))}
                  >
                    {lookup(id).title}{' '}
                    {node.space === lookup(id).space ? '→' : '↗'}
                  </button>
                ))}
              </footer>
            </article>
          </div>
        );
      })}
    </>
  );
}
/** @param {boolean} small */
function smallClass(small) {
  return small ? 'place' : 'topic';
}

/** @param {{explorer:Explorer}} props */
function Navigation({ explorer }) {
  const [menu, toggle] = useState(false);
  const [help, setHelp] = useState(false);
  const { space, view } = explorer;
  const zoom = Math.round((view.scale / fit(view)) * 100);
  return (
    <>
      <header className="wm-head">
        <button
          className="wm-index"
          type="button"
          aria-label="Указатель"
          aria-expanded={menu}
          onClick={() => {
            setHelp(false);
            toggle(!menu);
          }}
        >
          <span>☰</span> <b>Указатель</b>
        </button>
        <div
          className="wm-tabs"
          role="group"
          aria-label="Пространства"
        >
          {names.map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={i === space}
              onClick={() => {
                toggle(false);
                explorer.go(i);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </header>
      {menu && (
        <div
          className="wm-shade"
          onClick={() => toggle(false)}
        >
          <nav
            className="wm-menu"
            aria-label="Объекты Машины"
          >
            {Array.from(new Set(entries.map((n) => n.group))).map((group) => (
              <section key={group}>
                <h3>{group}</h3>
                {entries
                  .filter((n) => n.group === group)
                  .map((n) => (
                    <button
                      type="button"
                      key={n.key}
                      onClick={() => explorer.select(n)}
                    >
                      <span style={{ color: n.color }}>◇</span> {n.title}
                    </button>
                  ))}
              </section>
            ))}
          </nav>
        </div>
      )}
      <div className="wm-tools">
        <button
          type="button"
          aria-label="Назад"
          disabled={!explorer.canBack}
          onClick={explorer.back}
        >
          ↶
        </button>
        <button
          type="button"
          aria-label="Приблизить"
          onClick={() => explorer.zoom(1.35)}
        >
          +
        </button>
        <output>{zoom}%</output>
        <button
          type="button"
          aria-label="Отдалить"
          onClick={() => explorer.zoom(1 / 1.35)}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Общий вид"
          title="Общий вид"
          onClick={() => explorer.go(space, overview)}
        >
          ⌖
        </button>
      </div>
      <div
        className="wm-coordinates"
        aria-hidden="true"
      >
        X{' '}
        {Math.round((view.width / 2 - view.x) / view.scale)
          .toString()
          .padStart(4, '0')}{' '}
        Y{' '}
        {Math.round((view.height / 2 - view.y) / view.scale)
          .toString()
          .padStart(4, '0')}
      </div>
      <aside className={zoom > 100 ? 'wm-caption magnified' : 'wm-caption'}>
        <span>0{space + 1} / 02 · ДЕМО</span>
        <h2>{space ? 'Сеть знаний' : 'Эос'}</h2>
        <p>{space ? 'Системное пространство' : 'Период революции'}</p>
      </aside>
      {space === 0 && (
        <div className={'wm-legend' + (zoom === 100 ? ' overview' : '')}>
          {zones.map((n) => (
            <button
              type="button"
              key={n.key}
              style={{ color: n.color }}
              onClick={() => explorer.select(n)}
            >
              <Seal name={n.sign} />
              <span>{n.force}</span>
            </button>
          ))}
        </div>
      )}
      <footer className="wm-foot">
        <span>
          МИРОВАЯ МАШИНА<span aria-hidden="true">_</span>
        </span>
        <span>
          {space
            ? 'Выберите узел или тему'
            : 'Выберите территорию или приблизьте карту'}
        </span>
        <button
          type="button"
          aria-expanded={help}
          onClick={() => {
            toggle(false);
            setHelp(!help);
          }}
        >
          Управление ?
        </button>
      </footer>
      {help && (
        <div className="wm-help">
          <p>
            Тяните проекцию мышью или пальцем. Для масштаба используйте колесо,
            два пальца или кнопки + и −.
          </p>
          <p>
            Стрелки перемещают камеру, Home возвращает общий вид. Все объекты
            доступны через указатель.
          </p>
          <p>
            Чтобы сменить пространство, отдалите за границу обзора, сделайте
            паузу и повторите жест. Escape выключает терминал.
          </p>
          <p>Демонстрация. Границы, эмблемы и тексты условны.</p>
        </div>
      )}
      {explorer.warning && (
        <div
          role="status"
          className="wm-warning"
        >
          Отдалите ещё раз для перехода · {names[1 - space]}
        </div>
      )}
    </>
  );
}

/** @param {{onError:()=>void}} props */
export default function Machine({ onError }) {
  const container = useRef(/** @type {HTMLDivElement|null} */ (null));
  const host = useRef(/** @type {HTMLDivElement|null} */ (null));
  const [size, resize] = useState({ width: innerWidth, height: innerHeight });
  const [scene, setScene] = useState(
    /** @type {Awaited<ReturnType<typeof createProjection>>|null} */ (null),
  );
  const explorer = useExplorer(size);
  const { view, space, hover, wheel, keys, phase } = explorer;
  const handleWheel = useEffectEvent(wheel);
  useEffect(() => {
    const el = container.current,
      canvas = host.current;
    if (!el || !canvas) {
      return;
    }
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      resize((last) => {
        if (last.width === width && last.height === height) {
          return last;
        }
        return { width, height };
      });
    });
    observer.observe(el);
    let dead = false;
    // StrictMode сразу снимает первый эффект. Не создаём для него второй WebGL-контекст.
    const pending = Promise.resolve().then(() =>
      dead ? null : createProjection(canvas),
    );
    pending
      .then((value) => {
        if (!dead) {
          setScene(value);
        }
      })
      .catch(() => {
        if (!dead) {
          onError();
        }
      });
    return () => {
      dead = true;
      observer.disconnect();
      pending.then(
        (s) => s?.destroy(),
        () => {},
      );
    };
  }, [onError]);
  useLayoutEffect(() => {
    scene?.draw({ ...view, space, hover });
  }, [scene, view, space, hover]);
  useEffect(() => {
    const el = container.current;
    if (!el) {
      return;
    }
    /** @param {WheelEvent} event */
    function handle(event) {
      const card =
        event.target instanceof Element
          ? event.target.closest('.wm-sheet')
          : null;
      if (card && card.scrollHeight > card.clientHeight) {
        return;
      }
      event.preventDefault();
      handleWheel(
        event,
        /** @type {HTMLElement} */ (
          event.currentTarget
        ).getBoundingClientRect(),
      );
    }
    el.addEventListener('wheel', handle, { passive: false });
    return () => el.removeEventListener('wheel', handle);
  }, []);
  useEffect(() => {
    if (scene) {
      container.current?.focus({ preventScroll: true });
    }
  }, [scene, space, explorer.active]);
  return (
    <div
      className={'wm ' + (explorer.warning ? 'warn' : '')}
      onKeyDown={keys}
    >
      <div
        className="wm-view"
        tabIndex={-1}
        ref={container}
        aria-label={names[space]}
      >
        <div className={'wm-world ' + phase}>
          <div
            className="wm-grid"
            style={{
              backgroundPosition: view.x + 'px ' + view.y + 'px',
              backgroundSize: view.scale * 72 + 'px ' + view.scale * 72 + 'px',
            }}
          />
          <div
            ref={host}
            className="wm-pixi"
          />
          <div
            className="wm-surface"
            style={{ cursor: hover ? 'pointer' : 'grab' }}
            {...explorer.surface}
          />
          {scene && <Objects explorer={explorer} />}
        </div>
      </div>
      {scene ? (
        <Navigation explorer={explorer} />
      ) : (
        <div
          role="status"
          className="wm-boot"
        >
          Настройка проекции…
        </div>
      )}
    </div>
  );
}
