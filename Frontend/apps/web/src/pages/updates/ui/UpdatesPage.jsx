import { useEffect, useState } from 'react';
import {
  useUpdatesFeed,
  useUpdateTopics,
} from '../../../entities/update/index.js';
import { filterUpdates } from '../model/filter-updates.js';
import { UpdateTopicSelect } from './UpdateTopicSelect.jsx';
import { UpdatesTimeline } from './UpdatesTimeline.jsx';
import './updates-page.css';

const scales = [
  ['all', 'Все'],
  ['release', 'Релизы'],
];

const views = [
  {
    detailed: false,
    label: 'Компактно',
    icon: 'M3 3h18v3H3z M3 10.5h18v3H3z M3 18h18v3H3z',
  },
  {
    detailed: true,
    label: 'Подробно',
    icon: 'M3 3h18v18H3z M6 8h12M6 12h12M6 16h8',
  },
];

const viewKey = 'zarya.updates.view';

function readDetailedView() {
  try {
    return localStorage.getItem(viewKey) === 'detailed';
  } catch {
    return false;
  }
}

export default function UpdatesPage() {
  const { items, loading, error, hasMore, loadMore } = useUpdatesFeed();
  const [scale, setScale] = useState('all');
  const [topic, setTopic] = useState('');
  const [search, setSearch] = useState('');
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

  const candidates = filterUpdates(items, search, scale);
  const topics = useUpdateTopics(
    topic ? candidates.map(({ id }) => id) : [],
    topic,
  );
  const visible = topic
    ? candidates.filter(({ id }) => topics.matches.has(id))
    : candidates;

  useEffect(() => {
    if (hasMore && !loading && !error) {
      loadMore();
    }
  }, [hasMore, loading, error, loadMore]);

  const busy = loading || topics.loading;
  const filtered = Boolean(search.trim() || topic || scale !== 'all');

  return (
    <main
      id="content"
      className="updates-page"
      data-detailed={detailed}
      tabIndex={-1}
    >
      <div className="container">
        <div className="updates-layout">
          <div className="updates-layout__intro">
            <header className="updates-page__heading">
              <h1>Обновления</h1>
              <p>Хроника разработки «ЗАРЯ: Марш Революции»</p>
            </header>
            <div
              className="updates-controls"
              aria-label="Фильтры обновлений"
              role="group"
            >
              <div
                className="updates-controls__scale"
                role="group"
                aria-label="Масштаб"
              >
                {scales.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={scale === value}
                    onClick={() => setScale(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <UpdateTopicSelect
                titles={topics.titles}
                value={topic}
                onChange={setTopic}
              />
              <label className="updates-controls__search">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                >
                  <circle
                    cx="10"
                    cy="10"
                    r="6.5"
                  />
                  <path d="m15 15 6 6" />
                </svg>
                <input
                  type="search"
                  aria-label="Поиск обновлений"
                  placeholder="Версия или текст"
                  title="Поиск по версии, заголовку или тексту"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <button
                className="updates-controls__reset"
                aria-label="Сбросить"
                type="button"
                disabled={!filtered}
                title="Сбросить фильтры и поиск"
                onClick={() => {
                  setScale('all');
                  setTopic('');
                  setSearch('');
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M4 4v6h6M4 10a8 8 0 1 1 1 7" />
                </svg>
                <span>Сбросить</span>
              </button>
              <div
                className="updates-controls__view"
                role="group"
                aria-label="Вид обновлений"
              >
                {views.map((view) => (
                  <button
                    key={view.label}
                    type="button"
                    aria-pressed={detailed === view.detailed}
                    aria-label={view.label}
                    title={view.label}
                    onClick={() => changeView(view.detailed)}
                  >
                    <svg
                      aria-hidden="true"
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d={view.icon} />
                    </svg>
                  </button>
                ))}
              </div>
            </div>

            {busy && (
              <p
                className="updates-status"
                role="status"
              >
                {topics.loading
                  ? 'Проверяем темы обновлений…'
                  : 'Загружаем архив…'}
              </p>
            )}
            {error && (
              <div
                className="updates-status"
                role="alert"
              >
                Не удалось загрузить весь архив.{' '}
                <button
                  type="button"
                  onClick={loadMore}
                >
                  Повторить
                </button>
              </div>
            )}
            {topics.error && (
              <div
                className="updates-status"
                role="alert"
              >
                Не удалось проверить темы некоторых обновлений.{' '}
                <button
                  type="button"
                  onClick={topics.retry}
                >
                  Повторить
                </button>
              </div>
            )}
            {!busy && !error && !topics.error && !visible.length && (
              <p
                className="updates-status"
                role="status"
              >
                {filtered
                  ? 'По этим условиям ничего не найдено.'
                  : 'Опубликованных обновлений пока нет.'}
              </p>
            )}
          </div>
          {visible.length > 0 && (
            <UpdatesTimeline
              items={visible}
              detailed={detailed}
            />
          )}
        </div>
      </div>
    </main>
  );
}
