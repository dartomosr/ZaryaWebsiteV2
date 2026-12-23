// Модуль NewsArticle.jsx — операции раздела article.
import { ArticleGallery, ArticlePhoto } from './photo/index.js';
import { formatArticleText } from './article-typography.js';
// NewsArticle — отображает новости Article.
// Вход: item — текущая запись; backLink; publishedDate; children — вложенные элементы.
// Результат: разметка React для NewsArticle.
/** @param {{item:{title:string,summary?:string,bodyMarkdown?:string,coverUrl?:string|null,coverAlt?:string,coverCaption?:string},backLink:import('react').ReactNode,publishedDate:import('react').ReactNode,children:import('react').ReactNode}} props */
export function NewsArticle({ item, backLink, publishedDate, children }) {
  return (
    <ArticleGallery>
      <header className="publication-page__header">
        <h1>{formatArticleText(item.title)}</h1>
        <div className="publication-page__navigation">
          {backLink}
          {publishedDate}
        </div>
        {item.coverUrl && (
          <ArticlePhoto
            key={item.coverUrl}
            src={item.coverUrl}
            alt={item.coverAlt}
            caption={item.coverCaption && formatArticleText(item.coverCaption)}
            cover
          />
        )}
        {!item.bodyMarkdown && item.summary && (
          <p className="publication-page__summary">
            {formatArticleText(item.summary)}
          </p>
        )}
      </header>
      {children}
    </ArticleGallery>
  );
}
