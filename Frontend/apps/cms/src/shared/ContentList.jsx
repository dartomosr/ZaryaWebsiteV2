// Модуль ContentList.jsx — операции раздела shared.
import { Management } from './Management.jsx';
import { useEffect, useState } from 'react';
import { useDirectory } from './useDirectory.js';
import './content.css';
// ContentList — отображает список материалов с фильтрами.
// Вход: deny; area; load; renderItem.
// Результат: разметка React для ContentList.
/** @template {{scheduledAt:string|null,id:string,status:string,commentsEnabled:boolean,editVersion:number,draft:unknown}} T
 * @param {{deny:()=>void,area:'news'|'updates',load:(query:string,signal:AbortSignal)=>Promise<{items:T[],nextPage:number|null}>,renderItem:(item:T)=>import('react').ReactNode}} props */
export function ContentList({ deny, area, load, renderItem }) {
  const news = area === 'news';
  const filters = {
    all: 'Все',
    draft: 'Черновики',
    scheduled: 'Запланированные',
    published: 'Опубликованные',
    unpublished: 'Снятые',
    trashed: 'Корзина',
  };
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const { data, error, retry } = useDirectory(
    load,
    'page=' + page + '&pageSize=12&status=' + status,
    deny,
  );
  useEffect(() => {
    const next = data?.items.reduce(
      (min, item) =>
        item.scheduledAt ? Math.min(min, Date.parse(item.scheduledAt)) : min,
      Infinity,
    );
    if (!next || !Number.isFinite(next)) {
      return;
    }
    const delay = Math.min(2147483647, Math.max(1000, next - Date.now() + 100));
    const timer = window.setTimeout(retry, delay);
    return () => window.clearTimeout(timer);
  }, [data, retry]);
  return (
    <section className="cms-news">
      <div className="title">
        <h1>{news ? 'Новости' : 'Обновления'}</h1>
        <a
          className="primary"
          href={'#' + area + '/new'}
        >
          ＋ Создать {news ? 'новость' : 'обновление'}
        </a>
      </div>
      <div
        className="sort"
        role="group"
        aria-label={news ? 'Статус новости' : 'Статус обновления'}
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
      {!data && !error && (
        <p role="status">
          {news ? 'Загрузка новостей…' : 'Загрузка обновлений…'}
        </p>
      )}
      {data && (
        <>
          {!data.items.length && (
            <p>В этом разделе пока нет {news ? 'новостей' : 'обновлений'}.</p>
          )}
          {data.items.map((item) => (
            <div key={item.id + ':' + item.editVersion}>
              {renderItem(item)}
              <Management
                area={area}
                item={item}
                refresh={retry}
                deny={deny}
              />
            </div>
          ))}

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
