import { useEffect, useRef, useState } from 'react';
import type { ViewToken } from 'react-native';
import { recordChannelMessageViews } from './api';

/** Views are sent in batches, a moment after posts come on screen. */
const VIEW_FLUSH_MS = 1200;
/** The server takes at most this many announcements per call. */
const VIEW_BATCH = 50;

/** A post counts as seen once most of it has been on screen for a moment. */
export const CHANNEL_VIEWABILITY = { itemVisiblePercentThreshold: 60, minimumViewTime: 400 };

/**
 * Counts the announcements a member sees on the channel screen: each once per visit to the screen (the server counts each person once
 * per announcement in all), sent in small batches. Returns the FlatList's `onViewableItemsChanged`, which never changes (FlatList does
 * not allow it to). `postIdOf` reads an announcement id from a list row, or null for other rows.
 */
export function useChannelViews(channelId: string, postIdOf: (item: unknown) => string | null) {
  const channelRef = useRef(channelId);
  const postIdRef = useRef(postIdOf);
  const seen = useRef(new Set<string>());
  const pending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    channelRef.current = channelId;
    postIdRef.current = postIdOf;
  }, [channelId, postIdOf]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const [onViewableItemsChanged] = useState(() => {
    const flush = () => {
      timer.current = null;
      const ids = [...pending.current].slice(0, VIEW_BATCH);
      if (ids.length === 0 || !channelRef.current) return;
      ids.forEach((id) => pending.current.delete(id));
      recordChannelMessageViews(channelRef.current, ids).catch(() => {
        // A view that fails to send is not retried; it is only a count.
      });
      if (pending.current.size > 0) timer.current = setTimeout(flush, VIEW_FLUSH_MS);
    };
    return ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      for (const token of viewableItems) {
        const id = postIdRef.current(token.item);
        if (!id || seen.current.has(id)) continue;
        seen.current.add(id);
        pending.current.add(id);
      }
      if (pending.current.size > 0 && !timer.current) timer.current = setTimeout(flush, VIEW_FLUSH_MS);
    };
  });

  return onViewableItemsChanged;
}
