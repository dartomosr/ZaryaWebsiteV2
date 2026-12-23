// Модуль NewsContent.jsx — операции раздела ui.
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { NewsArticle } from '@zarya/ui/article';
import { publicationDate } from '../../../shared/api/publication.js';
// NewsContent — отображает текст новости.
// Вход: item — текущая запись; backLink.
// Результат: разметка React для NewsContent.
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement}} props */
export function NewsContent({ item, backLink }) {
  return (
    <NewsArticle
      item={item}
      backLink={backLink}
      publishedDate={
        <time dateTime={item.publishedAt}>
          {publicationDate.format(new Date(item.publishedAt))}
        </time>
      }
    >
      {item.bodyMarkdown && (
        <MarkdownContent articlePhotos>{item.bodyMarkdown}</MarkdownContent>
      )}
    </NewsArticle>
  );
}
