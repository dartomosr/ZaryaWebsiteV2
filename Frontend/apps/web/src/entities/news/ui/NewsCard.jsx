// Модуль NewsCard.jsx — операции раздела ui.
import { Link } from 'react-router';
import { publicationDate } from '../../../shared/api/publication.js';
import { NewsCardView } from '@zarya/ui/news-card';
// NewsCard — отображает карточку новости.
// Вход: item — текущая запись; headingLevel; linkProps.
// Результат: разметка React для NewsCard.
/**
 * @param {{
 *   item: import('../api/news.contract.js').NewsSummaryDto,
 *   headingLevel?: 2 | 3,
 *   linkProps?: Pick<import('react-router').LinkProps, 'state' | 'onClick'>,
 * }} props
 */
export function NewsCard({ item, headingLevel = 3, linkProps }) {
  return (
    <NewsCardView
      item={item}
      headingLevel={headingLevel}
      heading={
        <Link
          className="news-card__link"
          to={'/news/' + encodeURIComponent(item.id)}
          state={linkProps?.state}
          onClick={linkProps?.onClick}
        >
          {item.title}
        </Link>
      }
      date={
        <time dateTime={item.publishedAt}>
          {publicationDate.format(new Date(item.publishedAt))}
        </time>
      }
    />
  );
}
