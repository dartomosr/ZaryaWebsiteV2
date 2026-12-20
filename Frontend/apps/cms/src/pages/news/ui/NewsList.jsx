import { useState } from 'react';
import { Preview } from '../../../shared/media/index.js';
import { useDirectory } from '../../../shared/useDirectory.js';
import { listNews, statuses } from '../api/news.js';
import { fields } from '../model/newsDraft.js';
const filters = { all: 'Все', draft: 'Черновики', published: 'Опубликованные' };
const date = new Intl.DateTimeFormat('ru-RU');
/** @param {{deny:()=>void}} props */
export function NewsList({ deny }) {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const { data, error, retry } = useDirectory(
    listNews,
    'page=' + page + '&pageSize=12&status=' + status,
    deny,
  );
  return (
    <section className="cms-news">
      <div className="title">
        <h1>Новости</h1>
        <a
          className="primary"
          href="#news/new"
        >
          ＋ Создать новость
        </a>
      </div>
      <div
        className="sort"
        role="group"
        aria-label="Статус новости"
      >
        {Object.entries(filters).map(([key, label]) => {
          return (
            <button
              type="button"
              key={key}
              aria-pressed={status === key}
              onClick={() => {
                setStatus(key);
                setPage(1);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            type="button"
            className="plain"
            onClick={retry}
          >
            Повторить
          </button>
        </p>
      )}
      {!data && !error && <p role="status">Загрузка новостей…</p>}
      {data && (
        <>
          {!data.items.length && <p>В этом разделе пока нет новостей.</p>}
          {data.items.map((item) => {
            const { title, coverMediaId } = fields(item);

            function renderCover() {
              if (coverMediaId) {
                return (
                  <Preview
                    id={coverMediaId}
                    deny={deny}
                  />
                );
              }

              return <span aria-hidden="true">З</span>;
            }

            return (
              <a
                key={item.id}
                className="news-row"
                href={'#news/' + encodeURIComponent(item.id)}
              >
                <span className="news-thumb">{renderCover()}</span>
                <span>
                  <strong>{title.trim() || 'Без названия'}</strong>
                  {statuses[item.status]}
                  {item.status === 'published' && item.draft && (
                    <span className="news-edits"> · Есть правки</span>
                  )}
                </span>
                {item.published && (
                  <time dateTime={item.published.publishedAt}>
                    {date.format(new Date(item.published.publishedAt))}
                  </time>
                )}
              </a>
            );
          })}
          {(page > 1 || data.nextPage) && (
            <div className="news-pages">
              <button
                type="button"
                className="plain"
                disabled={page === 1}
                onClick={() => {
                  setPage(page - 1);
                }}
              >
                ← Назад
              </button>
              <span>Страница {page}</span>
              <button
                type="button"
                className="plain"
                disabled={!data.nextPage}
                onClick={() => {
                  if (data.nextPage) {
                    setPage(data.nextPage);
                  }
                }}
              >
                Далее →
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
