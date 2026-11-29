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
      {new Date(item.publishedAt).toLocaleDateString('ru-RU', {
        timeZone: 'UTC',
      })}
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
        <Heading className="news-card__title">{item.title}</Heading>
        <p>{item.summary}</p>
        {dateAtBottom && date}
      </div>
    </article>
  );
}
