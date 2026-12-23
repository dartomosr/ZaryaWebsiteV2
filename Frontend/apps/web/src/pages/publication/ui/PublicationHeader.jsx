// Модуль PublicationHeader.jsx — операции раздела ui.
import { publicationDate } from '../../../shared/api/publication.js';
import { formatArticleText } from '@zarya/ui/article';
// PublicationHeader — отображает заголовок и дату материала.
// Вход: item — текущая запись; backLink.
// Результат: разметка React для PublicationHeader.
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement}} props */
export function PublicationHeader({ item, backLink }) {
  const publishedDate = (
    <time dateTime={item.publishedAt}>
      {publicationDate.format(new Date(item.publishedAt))}
    </time>
  );

  return (
    <header className="publication-page__header">
      {backLink}
      <h1>{formatArticleText(item.title)}</h1>

      <p className="publication-page__meta">
        {item.version && <span>Версия {item.version}</span>}
        <span>Опубликовано {publishedDate}</span>
        {item.releaseDate && (
          <span>
            Выпуск{' '}
            <time dateTime={item.releaseDate}>
              {publicationDate.format(new Date(item.releaseDate))}
            </time>
          </span>
        )}
      </p>
      <p className="publication-page__summary">
        {formatArticleText(item.summary)}
      </p>
    </header>
  );
}
