import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import './news-card.css';

const coverPalettes = [
  { glow: '#7868b566', depth: '#25284e', shadow: '#141322' },
  { glow: '#c684544a', depth: '#412542', shadow: '#1a121f' },
  { glow: '#a36ac264', depth: '#38234e', shadow: '#1b1429' },
  { glow: '#5e78bb5c', depth: '#223454', shadow: '#121726' },
];

/** @param {string} id */
function coverGradient(id) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }

  const seed = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
  const { glow, depth, shadow } = coverPalettes[seed % coverPalettes.length];
  const glowX = 12 + ((seed >>> 4) % 77);
  const glowY = 3 + ((seed >>> 12) % 38);
  const angle = 145 + ((seed >>> 19) % 66);

  return [
    `radial-gradient(ellipse at ${glowX}% ${glowY}%, ${glow}, transparent 72%)`,
    `linear-gradient(${angle}deg, ${depth}, ${shadow} 86%)`,
  ].join(', ');
}

/** @param {string} title */
function coverTitleSize(title) {
  if (title.length > 32) {
    return 'long';
  }
  if (title.length > 18) {
    return 'medium';
  }
  return 'short';
}

/**
 * @param {{
 *   item: import('../api/news.contract.js').NewsSummaryDto,
 *   headingLevel?: 2 | 3,
 *   linkProps?: Pick<import('react-router').LinkProps, 'state' | 'onClick'>,
 * }} props
 */
export function NewsCard({ item, headingLevel = 3, linkProps }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <div className="news-card-stack">
      <article className="news-card">
        <div
          className="news-card__cover"
          style={{ backgroundImage: coverGradient(item.id) }}
        >
          {item.coverUrl && (
            <img
              key={item.coverUrl}
              src={item.coverUrl}
              alt=""
              loading="lazy"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          )}
          <span
            aria-hidden="true"
            className="news-card__fallback"
            data-title={item.title}
            data-title-size={coverTitleSize(item.title)}
            data-preview={item.summary}
          />
        </div>
        <div className="news-card__body">
          <Heading className="news-card__title">
            <Link
              className="news-card__link"
              to={'/news/' + encodeURIComponent(item.id)}
              state={linkProps?.state}
              onClick={linkProps?.onClick}
            >
              {item.title}
            </Link>
          </Heading>
          <p>{item.summary}</p>
          <time dateTime={item.publishedAt}>
            {publicationDate.format(new Date(item.publishedAt))}
          </time>
        </div>
      </article>
    </div>
  );
}
