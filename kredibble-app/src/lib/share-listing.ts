import type { Listing } from './opportunityListing';

/** True when a listing has a share link: every listing posted from the dashboard, but not the older events and grants (no `moderationStatus`). */
export const canShareListing = (item: Listing | null | undefined): boolean => !!item?.id && item.moderationStatus !== undefined;

/** What is sent when a listing is shared: its title, then the link on a line of its own so chat apps make a preview of it. */
export const shareMessage = (item: Listing, url: string): string => [String(item.title ?? '').trim(), url].filter(Boolean).join('\n\n');
