import { UpdateCard, useUpdatesFeed } from '../../../entities/update/index.js';
import { PublicationFeed } from '../../../shared/ui/publication-feed/index.js';
import './updates-page.css';

export default function UpdatesPage() {
  const { items, loading, error, hasMore, loadMore } = useUpdatesFeed();
  return (
    <PublicationFeed
      title="Обновления"
      description="История версий игры «ЗАРЯ: Марш Революции»."
      feedLabel="Опубликованные обновления"
      loadingMessage="Загрузка обновлений…"
      emptyMessage="Опубликованных обновлений пока нет."
      loadLabel="Загрузить обновления"
      hasItems={items.length > 0}
      loading={loading}
      error={error}
      hasMore={hasMore}
      loadMore={loadMore}
    >
      <ol
        className="updates-timeline"
        role="list"
        aria-busy={loading}
      >
        {items.map((item) => (
          <li
            key={item.id}
            className="updates-timeline__entry"
          >
            <UpdateCard
              item={item}
              headingLevel={2}
              variant="accented"
            />
          </li>
        ))}
      </ol>
    </PublicationFeed>
  );
}
