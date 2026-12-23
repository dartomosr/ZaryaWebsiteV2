// Модуль NewsPage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useLayoutEffect, useRef } from 'react';
import { NewsCard, useNewsFeed } from '../../../entities/news/index.js';
import { PublicationFeed } from '../../../shared/ui/publication-feed/index.js';

// NewsPage — отображает страницу новостей.
// Вход: scrollPosition; onOpenNews.
// Результат: разметка React для NewsPage.
/** @param {{ scrollPosition?: number, onOpenNews?: () => void }} props */
export default function NewsPage({ scrollPosition, onOpenNews }) {
  usePageMetadata('Новости', 'Публикации проекта «ЗАРЯ: Марш Революции».');
  const { items, loading, error, hasMore, loadMore } = useNewsFeed();
  const restored = useRef(false);
  const linkProps = onOpenNews && {
    state: { fromNewsFeed: true },
    onClick: onOpenNews,
  };

  useLayoutEffect(() => {
    if (
      restored.current ||
      scrollPosition === undefined ||
      items.length === 0
    ) {
      return;
    }
    restored.current = true;
    window.scrollTo({ top: scrollPosition, behavior: 'instant' });
  }, [items.length, scrollPosition]);

  return (
    <PublicationFeed
      title="Новости"
      description="Публикации проекта «ЗАРЯ: Марш Революции»."
      feedLabel="Опубликованные новости"
      loadingMessage="Загрузка новостей…"
      emptyMessage="Опубликованных новостей пока нет."
      loadLabel="Загрузить новости"
      actionVariant="star"
      endMessage="На этом новости все"
      hasItems={items.length > 0}
      loading={loading}
      error={error}
      hasMore={hasMore}
      loadMore={loadMore}
    >
      <div
        className="news-grid news-grid--three"
        aria-busy={loading}
      >
        {items.map((item) => {
          return (
            <NewsCard
              key={item.id}
              item={item}
              headingLevel={2}
              linkProps={linkProps}
            />
          );
        })}
      </div>
    </PublicationFeed>
  );
}
