// Модуль UpdateContinuation.jsx — операции раздела ui.
import { useEffect } from 'react';
import { Link } from 'react-router';
import { useUpdatesFeed } from '../../../entities/update/index.js';

// UpdateContinuation — отображает переход к другим выпускам.
// Вход: id — ключ записи.
// Результат: разметка React для UpdateContinuation.
/** @param {{ id: string }} props */
export function UpdateContinuation({ id }) {
  const { items, loading, error, hasMore, loadMore } = useUpdatesFeed();
  const index = items.findIndex((item) => item.id === id);
  const older = index < 0 ? undefined : items[index + 1];
  const newer = index > 0 ? items[index - 1] : undefined;
  const needsMore = index < 0 || !older;

  useEffect(() => {
    if (needsMore && hasMore && !loading && !error) {
      loadMore();
    }
  }, [needsMore, hasMore, loading, error, loadMore]);

  return (
    <>
      {needsMore && error && (
        <button
          type="button"
          className="button button--outline"
          onClick={loadMore}
        >
          Повторить поиск соседних обновлений
        </button>
      )}
      {(older || newer) && (
        <nav
          className="publication-page__neighbors"
          aria-label="Соседние обновления"
        >
          {older && (
            <Link
              rel="prev"
              to={'/updates/' + encodeURIComponent(older.id)}
            >
              <span>← Предыдущее обновление</span>
              <strong>
                {[older.version, older.title].filter(Boolean).join(' · ')}
              </strong>
            </Link>
          )}
          {newer && (
            <Link
              rel="next"
              to={'/updates/' + encodeURIComponent(newer.id)}
            >
              <span>Следующее обновление →</span>
              <strong>
                {[newer.version, newer.title].filter(Boolean).join(' · ')}
              </strong>
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
