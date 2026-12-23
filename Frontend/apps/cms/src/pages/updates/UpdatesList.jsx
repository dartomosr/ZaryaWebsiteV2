// Модуль UpdatesList.jsx — операции раздела updates.
import { ScheduledTime } from '../../shared/Schedule.jsx';
import { ContentList } from '../../shared/ContentList.jsx';
import { Preview } from '../../shared/media/index.js';
import { listUpdates, statuses } from './api.js';
import { fields, hasEdits } from './model.js';
const date = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' });
// UpdatesList — отображает список выпусков.
// Вход: deny.
// Результат: разметка React для UpdatesList.
/** @param {{deny:()=>void}} props */
export function UpdatesList({ deny }) {
  return (
    <ContentList
      area="updates"
      deny={deny}
      load={listUpdates}
      renderItem={(item) => {
        const { title, version, summary, coverMediaId, releaseDate } =
          fields(item);
        return (
          <a
            key={item.id}
            className="news-row update-row"
            href={'#updates/' + encodeURIComponent(item.id)}
          >
            <span className="news-thumb">
              {coverMediaId ? (
                <Preview
                  id={coverMediaId}
                  deny={deny}
                />
              ) : (
                <span aria-hidden="true">З</span>
              )}
            </span>
            <span>
              <strong>
                <span className="update-version">
                  {version.trim() || 'Без версии'}
                </span>{' '}
                {title.trim() || 'Без названия'}
              </strong>
              {summary.trim() && (
                <span className="update-summary">{summary}</span>
              )}
              {statuses[item.status]}
              {item.scheduledAt && (
                <>
                  {' '}
                  · <ScheduledTime time={item.scheduledAt} />
                </>
              )}
              {hasEdits(item) && (
                <span className="news-edits"> · Есть правки</span>
              )}
              {item.published && (
                <time dateTime={item.published.publishedAt}>
                  {' '}
                  · Публикация{' '}
                  {date.format(new Date(item.published.publishedAt))}
                </time>
              )}
              {releaseDate && (
                <time dateTime={releaseDate}>
                  {' '}
                  · Дата выхода {date.format(new Date(releaseDate))}
                </time>
              )}
            </span>
            <span className="update-open">Открыть →</span>
          </a>
        );
      }}
    />
  );
}
