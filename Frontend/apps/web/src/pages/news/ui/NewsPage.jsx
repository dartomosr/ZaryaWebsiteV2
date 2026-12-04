import { NewsCard, useNewsFeed } from '../../../entities/news/index.js';
import { PublicationFeed } from '../../../shared/ui/publication-feed/PublicationFeed.jsx';

export default function NewsPage() {
  const { items, loading, error, hasMore, loadMore } = useNewsFeed();
  return (
    <PublicationFeed
      title="Новости"
      description="Публикации проекта «ЗАРЯ: Марш Революции»."
      feedLabel="Опубликованные новости"
      loadingMessage="Загрузка новостей…"
      emptyMessage="Опубликованных новостей пока нет."
      loadLabel="Загрузить новости"
      hasItems={items.length > 0}
      loading={loading}
      error={error}
      hasMore={hasMore}
      loadMore={loadMore}
    >
      <div
        className="news-grid publication-feed__grid"
        aria-busy={loading}
      >
        {items.map((item) => (
          <NewsCard
            key={item.id}
            item={item}
            headingLevel={2}
          />
        ))}
      </div>
    </PublicationFeed>
  );
}
