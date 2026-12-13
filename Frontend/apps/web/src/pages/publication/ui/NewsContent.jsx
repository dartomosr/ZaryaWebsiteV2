import { ArticleGallery } from '../../../shared/ui/article-photo/index.js';
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { PublicationHeader } from './PublicationHeader.jsx';
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement}} props */
export function NewsContent({ item, backLink }) {
  return (
    <ArticleGallery>
      <PublicationHeader
        isNews
        item={item}
        backLink={backLink}
      />
      {item.bodyMarkdown && (
        <MarkdownContent articlePhotos>{item.bodyMarkdown}</MarkdownContent>
      )}
    </ArticleGallery>
  );
}
