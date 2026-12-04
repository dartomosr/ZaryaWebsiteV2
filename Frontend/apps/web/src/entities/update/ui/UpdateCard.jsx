import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import './update-card.css';

/**
 * @param {{
 *   item: { id: string, title: string, summary: string, version: string | null, publishedAt: string, coverUrl?: string | null },
 *   headingLevel?: 2 | 3,
 *   showCover?: boolean,
 * }} props
 */
export function UpdateCard({ item, headingLevel = 3, showCover = false }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <Link
      className={
        showCover && item.coverUrl
          ? 'update-card update-card--illustrated'
          : 'update-card'
      }
      to={'/updates/' + encodeURIComponent(item.id)}
      aria-label={item.title}
    >
      {showCover && item.coverUrl && (
        <div className="update-card__cover">
          <img
            src={item.coverUrl}
            loading="lazy"
            alt=""
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        </div>
      )}
      {item.version && (
        <strong className="update-card__version">
          <span className="update-card__version-label">Версия </span>
          {item.version}
        </strong>
      )}
      <div className="update-card__copy">
        <Heading>{item.title}</Heading>
        <p>{item.summary}</p>
      </div>
      <time dateTime={item.publishedAt}>
        {publicationDate.format(new Date(item.publishedAt))}
      </time>
    </Link>
  );
}
