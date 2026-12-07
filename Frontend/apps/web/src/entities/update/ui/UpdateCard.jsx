import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import './update-card.css';

/**
 * @param {{
 *   item: {
 *     id: string,
 *     title: string,
 *     summary: string,
 *     version: string | null,
 *     publishedAt: string,
 *   },
 *   headingLevel?: 2 | 3,
 *   variant?: 'default' | 'accented',
 * }} props
 */
export function UpdateCard({ item, headingLevel = 3, variant = 'default' }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const className =
    variant === 'default'
      ? 'update-card'
      : `update-card update-card--${variant}`;

  return (
    <Link
      className={className}
      to={'/updates/' + encodeURIComponent(item.id)}
      aria-label={item.title}
      aria-description={item.version ? `Версия ${item.version}` : undefined}
    >
      {item.version && (
        <strong className="update-card__version">
          <span className="update-card__version-label">Версия </span>
          {item.version}
          {variant === 'accented' && (
            <span
              className="update-card__version-highlight"
              aria-hidden="true"
              data-version={item.version}
            />
          )}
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
