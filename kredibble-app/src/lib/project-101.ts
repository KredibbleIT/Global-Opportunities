import { stillOpen } from './listing-card';
import { orgOf, type Listing } from './opportunityListing';

/**
 * The "101 Training Sessions" ad on Home opens the Training list. These rules keep its promise there: the sessions come first once they are posted,
 * and until then the list says that they are on the way.
 */

/** The address the ad opens. `ad=101` is what tells the list to follow these rules. */
export const PROJECT_101_ROUTE = '/opportunities/category?key=training&ad=101';

/** True for a listing that is one of the sessions: its title or organisation names Project 101 or the 101 training. */
export const isProject101 = (item: Listing): boolean =>
  /\bproject\s*101\b|\b101\s+(training|sessions?)\b/i.test(`${item.title ?? ''} ${orgOf(item)}`);

/** The open sessions first, everything else in the order it came in. */
export function project101First(items: Listing[], categoryKey?: string, now: Date = new Date()): { items: Listing[]; hasSessions: boolean } {
  const sessions = stillOpen(items.filter(isProject101), categoryKey, now);
  const first = new Set(sessions);
  return { items: [...sessions, ...items.filter((item) => !first.has(item))], hasSessions: sessions.length > 0 };
}
