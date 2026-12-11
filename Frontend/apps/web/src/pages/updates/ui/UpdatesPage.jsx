import { useEffect, useState } from 'react';
import {
  useUpdatesFeed,
  useUpdateTopics,
} from '../../../entities/update/index.js';
import { versionInfo } from '../model/version-info.js';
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
  const candidates = items.filter((item) => {
    const { type } = versionInfo(item.version);
    const searchable = [item.version, item.title, item.summary]
      .join(' ')
      .toLocaleLowerCase('ru');
    return (
      (scale === 'all' || type === scale) &&
      words.every((word) => searchable.includes(word))
    );
  });
  const topics = useUpdateTopics(
    topic ? candidates.map(({ id }) => id) : [],
    topic,
  );
  const visible = candidates.filter(
    ({ id }) => !topic || topics.matches.has(id),
  );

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
          <select
            aria-label="Тема"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          >
            <option value="">Все темы</option>
            {topics.titles.map((title) => (
              <option key={title}>{title}</option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Поиск обновлений"
            placeholder="Версия, заголовок или текст"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {filtered && (
            <button
              type="button"
              onClick={() => {
                setScale('all');
                setTopic('');
                setSearch('');
              }}
            >
              Сбросить
            </button>
          )}
        </div>

        {busy && (
          <p
            className="updates-status"
            role="status"
          >
            {topics.loading ? 'Проверяем темы обновлений…' : 'Загружаем архив…'}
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
        {visible.length > 0 && <UpdatesTimeline items={visible} />}
      </div>
    </main>
  );
}
