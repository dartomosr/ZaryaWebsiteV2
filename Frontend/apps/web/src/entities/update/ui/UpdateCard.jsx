// Модуль UpdateCard.jsx — операции раздела ui.
import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import './update-card.css';

const narrowVersionGlyphs = new Map([
  ['.', 0.28],
  ['1', 0.42],
]);

// UpdateCard — отображает карточку обновления.
// Вход: item — текущая запись; headingLevel; onOpen; variant.
// Результат: разметка React для UpdateCard.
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
 *   onOpen?: (id:string) => void,
 *   variant?: 'default' | 'accented',
 * }} props
 */
export function UpdateCard({
  item,
  headingLevel = 3,
  onOpen,
  variant = 'default',
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const className =
    variant === 'default'
      ? 'update-card'
      : `update-card update-card--${variant}`;
  // Estimate the width in ems using the Zarya Poster digit and separator widths.
  const versionWidth = [...(item.version ?? '')].reduce((width, character) => {
    const glyphWidth = narrowVersionGlyphs.get(character);
    if (glyphWidth != null) {
      return width + glyphWidth;
    }
    if (/[0-9]/.test(character)) {
      return width + 0.64;
    }
    return width + 1.15;
  }, 0);

  let handleOpen;
  if (onOpen) {
    handleOpen = () => {
      return onOpen(item.id);
    };
  }

  return (
    <Link
      className={className}
      to={'/updates/' + encodeURIComponent(item.id)}
      state={onOpen ? { fromUpdates: true } : undefined}
      onClick={handleOpen}
      aria-label={item.title}
      aria-description={item.version ? `Версия ${item.version}` : undefined}
    >
      {item.version && (
        <strong
          className="update-card__version"
          style={
            /** @type {import('react').CSSProperties & {'--update-version-width': number}} */ ({
              '--update-version-width': versionWidth,
            })
          }
        >
          <span className="update-card__version-label">Версия </span>
          <span className="update-card__version-value">{item.version}</span>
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
