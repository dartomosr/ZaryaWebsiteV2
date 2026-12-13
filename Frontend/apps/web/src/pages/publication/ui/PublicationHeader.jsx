import { publicationDate } from '../../../shared/api/publication.js';
import { ArticlePhoto } from '../../../shared/ui/article-photo/index.js';
import { formatArticleText } from '../../../shared/ui/markdown/article-typography.js';
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement,isNews:boolean}} props */
export function PublicationHeader({ item, backLink, isNews }) {
  const publishedDate = (
    <time dateTime={item.publishedAt}>
      {publicationDate.format(new Date(item.publishedAt))}
    </time>
  );

  return (
    <header className="publication-page__header">
      {!isNews && backLink}
      <h1>{formatArticleText(item.title)}</h1>
      {!isNews && (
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
      )}
      {isNews && (
        <div className="publication-page__navigation">
          {backLink}
          {publishedDate}
        </div>
      )}
      {isNews && item.coverUrl && (
        <ArticlePhoto
          key={item.coverUrl}
          src={item.coverUrl}
          alt={item.coverAlt}
          caption={item.coverCaption && formatArticleText(item.coverCaption)}
          cover
        />
      )}
      {(!isNews || !item.bodyMarkdown) && (
        <p className="publication-page__summary">
          {formatArticleText(item.summary)}
        </p>
      )}
    </header>
  );
}
