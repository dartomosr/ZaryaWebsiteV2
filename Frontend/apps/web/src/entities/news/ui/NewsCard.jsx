import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import './news-card.css';

/**
 * @param {{
 *   item: import('../api/news.contract.js').NewsSummaryDto,
 *   headingLevel?: 2 | 3,
 *   dateAtBottom?: boolean,
 * }} props
 */
export function NewsCard({ item, headingLevel = 3, dateAtBottom = false }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const date = (
    <time dateTime={item.publishedAt}>
      {publicationDate.format(new Date(item.publishedAt))}
    </time>
  );

  return (
    <article className="news-card">
      <div className="news-card__cover">
        <span
          aria-hidden="true"
          className="news-card__symbol"
        >
          З
        </span>
        <img
          src={item.coverUrl}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      </div>
      <div className="news-card__body">
        {!dateAtBottom && date}
        <Heading className="news-card__title">
          <Link
            className="news-card__link"
            to={'/news/' + encodeURIComponent(item.id)}
          >
            {item.title}
          </Link>
        </Heading>
        <p>{item.summary}</p>
        {dateAtBottom && date}
      </div>
    </article>
  );
}
