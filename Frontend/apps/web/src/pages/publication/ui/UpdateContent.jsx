// Модуль UpdateContent.jsx — операции раздела ui.
import { ArticleGallery, ArticlePhoto } from '@zarya/ui/article';
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { PublicationHeader } from './PublicationHeader.jsx';
// UpdateContent — отображает описание обновления.
// Вход: item — текущая запись; backLink.
// Результат: разметка React для UpdateContent.
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement}} props */
export function UpdateContent({ item, backLink }) {
  return (
    <ArticleGallery>
      <PublicationHeader
        item={item}
        backLink={backLink}
      />
      {item.coverUrl && (
        <ArticlePhoto
          cover
          key={item.coverUrl}
          src={item.coverUrl}
        />
      )}
      {item.sections?.map(({ title, markdown }) => {
        return (
          <section
            key={title}
            className="publication-page__section"
          >
            <h2>{title}</h2>
            <MarkdownContent articlePhotos>{markdown}</MarkdownContent>
          </section>
        );
      })}
    </ArticleGallery>
  );
}
