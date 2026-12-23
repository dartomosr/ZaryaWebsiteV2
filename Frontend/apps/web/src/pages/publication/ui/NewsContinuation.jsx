// Модуль NewsContinuation.jsx — операции раздела ui.
import { useEffect } from 'react';
import { NewsCard, useNewsFeed } from '../../../entities/news/index.js';

// NewsContinuation — отображает переход к другим новостям.
// Вход: id — ключ записи.
// Результат: разметка React для NewsContinuation.
/** @param {{ id: string }} props */
export function NewsContinuation({ id }) {
  const { items, loading, error, hasMore, loadMore } = useNewsFeed({
    forPublication: true,
  });
  const index = items.findIndex((item) => item.id === id);
  // The feed runs newest first. Show the previous publication, then the
  // next two in chronological order. Fill archive edges with nearby items.
  const newer = items
    .slice(Math.max(0, index - 3), Math.max(0, index))
    .reverse();
  const older = index < 0 ? [] : items.slice(index + 1, index + 4);
  const otherNews = [...older.slice(0, 1), ...newer, ...older.slice(1)].slice(
    0,
    3,
  );
  const needsMore = index < 0 || older.length === 0 || otherNews.length < 3;

  useEffect(() => {
    if (needsMore && hasMore && !loading && !error) {
      loadMore();
    }
  }, [needsMore, hasMore, loading, error, loadMore]);

  return (
    <>
      {error && needsMore && (
        <button
          type="button"
          className="button button--outline"
          onClick={loadMore}
        >
          Повторить загрузку новостей
        </button>
      )}
      {otherNews.length > 0 && (
        <section
          className="publication-page__related"
          aria-labelledby="publication-related-heading"
        >
          <h2 id="publication-related-heading">Другие новости</h2>
          <div className="news-grid news-grid--three">
            {otherNews.map((item) => {
              return (
                <NewsCard
                  key={item.id}
                  item={item}
                />
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
