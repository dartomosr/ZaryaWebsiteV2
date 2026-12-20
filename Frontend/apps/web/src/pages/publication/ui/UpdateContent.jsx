import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { PublicationHeader } from './PublicationHeader.jsx';
/** @param {{item:import('../model/usePublication.js').Publication,backLink:import('react').ReactElement}} props */
export function UpdateContent({ item, backLink }) {
  return (
    <>
      <PublicationHeader
        item={item}
        backLink={backLink}
      />
      {item.coverUrl && (
        <PublicationCover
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
            <MarkdownContent>{markdown}</MarkdownContent>
          </section>
        );
      })}
    </>
  );
}
/** @param {{ src: string }} props */
function PublicationCover({ src }) {
  return (
    <img
      className="publication-page__cover"
      src={src}
      alt=""
      onError={(event) => {
        event.currentTarget.hidden = true;
      }}
    />
  );
}
