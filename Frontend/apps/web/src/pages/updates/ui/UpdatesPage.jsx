import { useEffect, useState } from 'react';
import {
  useUpdatesFeed,
  useUpdateTopics,
} from '../../../entities/update/index.js';
import { versionInfo } from '../model/version-info.js';
import { UpdateTopicSelect } from './UpdateTopicSelect.jsx';
import { UpdatesTimeline } from './UpdatesTimeline.jsx';
import './updates-page.css';

const scales = [
  ['all', 'Все'],
  ['release', 'Релизы'],
  ['patch', 'Патчи'],
];

export default function UpdatesPage() {
  const { items, loading, error, hasMore, loadMore } = useUpdatesFeed();
  const [scale, setScale] = useState('all');
  const [topic, setTopic] = useState('');
  const [search, setSearch] = useState('');
  const words = search
    .toLocaleLowerCase('ru')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  /** @type {string[]} */
  const versions = [];
  /** @type {string[]} */
  const terms = [];
  for (const word of words) {
    if (/^v?\d+\.\d+(?:\.\d+(?:[-+].+)?)?$/.test(word)) {
      versions.push(word.replace(/^v/, ''));
    } else {
      terms.push(word);
    }
  }
  const candidates = items.filter((item) => {
    if (scale === 'all' && !words.length) {
      return true;
    }
    const info = versionInfo(item.version);
    if (scale !== 'all' && info.type !== scale) {
      return false;
    }
    if (versions.length) {
      const number = item.version?.trim().toLowerCase().replace(/^v/, '');
      const matches = versions.every(
        (query) => query === number || query === info.branch,
      );
      if (!matches) {
        return false;
      }
    }
    if (!terms.length) {
      return true;
    }
    const searchable = [item.version, item.title, item.summary]
      .join(' ')
      .toLocaleLowerCase('ru');
    return terms.every((word) => searchable.includes(word));
  });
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
  const filtered = Boolean(words.length || topic || scale !== 'all');

  return (
    <main
      id="content"
      className="updates-page"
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
          {visible.length > 0 && <UpdatesTimeline items={visible} />}
        </div>
      </div>
    </main>
  );
}
