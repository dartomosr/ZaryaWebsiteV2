// Модуль NewsList.jsx — операции раздела ui.
import { ScheduledTime } from '../../../shared/Schedule.jsx';
import { ContentList } from '../../../shared/ContentList.jsx';
import { Preview } from '../../../shared/media/index.js';

import { listNews, statuses } from '../api/news.js';
import { fields } from '../model/newsDraft.js';
const date = new Intl.DateTimeFormat('ru-RU');
// NewsList — отображает список новостей.
// Вход: deny.
// Результат: разметка React для NewsList.
/** @param {{deny:()=>void}} props */
export function NewsList({ deny }) {
  return (
    <ContentList
      area="news"
      load={listNews}
      deny={deny}
      renderItem={(item) => {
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
              {item.scheduledAt && (
                <>
                  {' '}
                  · <ScheduledTime time={item.scheduledAt} />
                </>
              )}
              {item.published && item.draft && (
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
      }}
    />
  );
}
