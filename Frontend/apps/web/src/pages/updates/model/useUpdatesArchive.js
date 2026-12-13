import { useEffect } from 'react';
import {
  useUpdatesFeed,
  useUpdateTopics,
} from '../../../entities/update/index.js';
import { filterUpdates } from './filter-updates.js';
/** @param {{search:string,scale:string,topic:string}} filters */
export function useUpdatesArchive({ search, scale, topic }) {
  const { items, loading, error, hasMore, loadMore } = useUpdatesFeed();
  const candidates = filterUpdates(items, search, scale);
  const topics = useUpdateTopics(
    topic ? candidates.map(({ id }) => id) : [],
    topic,
  );
  const visible = topic
    ? candidates.filter(({ id }) => topics.matches.has(id))
    : candidates;

  useEffect(() => {
    if (hasMore && !loading && !error) {
      loadMore();
    }
  }, [hasMore, loading, error, loadMore]);

  const busy = loading || topics.loading;
  return { busy, error, loadMore, topics, visible };
}
