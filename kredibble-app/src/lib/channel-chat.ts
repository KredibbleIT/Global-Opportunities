import type { ChatMessage } from './api';
import { compactCount } from './post-engagement';

/**
 * Layout rules for the channel screen (a WhatsApp-style channel): date dividers between announcements, reactions that change on screen
 * straight away, and the follower line in the header.
 */

export type ChannelRow =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'post'; key: string; post: ChatMessage };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today", "Yesterday", "12 Dec", or "12 Dec 2025" for another year. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const label = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}

/** The announcements (oldest first) with a date divider before the first one of each day. */
export function withDayDividers(posts: ChatMessage[], now: Date = new Date()): ChannelRow[] {
  const rows: ChannelRow[] = [];
  let lastLabel = '';
  for (const post of posts) {
    const label = dayLabel(post.createdAt, now);
    if (label && label !== lastLabel) {
      rows.push({ kind: 'day', key: `day-${post.id}`, label });
      lastLabel = label;
    }
    rows.push({ kind: 'post', key: post.id, post });
  }
  return rows;
}

/** Tapping the reaction you already gave takes it back; any other reaction replaces it. */
export const nextChannelReaction = (post: Pick<ChatMessage, 'myReaction'>, emoji: string): string | null =>
  (post.myReaction === emoji ? null : emoji);

/** The post as it looks once the caller's reaction changes to `emoji` (or is taken back with null), before the server answers. */
export function withMyReaction<T extends Pick<ChatMessage, 'reactions' | 'myReaction'>>(post: T, emoji: string | null): T {
  const totals = new Map((post.reactions ?? []).map((reaction) => [reaction.emoji, reaction.count]));
  if (post.myReaction) totals.set(post.myReaction, (totals.get(post.myReaction) ?? 1) - 1);
  if (emoji) totals.set(emoji, (totals.get(emoji) ?? 0) + 1);
  const reactions = [...totals.entries()].filter(([, count]) => count > 0).map(([value, count]) => ({ emoji: value, count }));
  reactions.sort((a, b) => b.count - a.count);
  return { ...post, reactions, myReaction: emoji };
}

/** "1 follower", "850 followers", "1.2k followers"; empty when the count is unknown. */
export const followersLabel = (count: unknown): string => {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return '';
  return `${compactCount(count)} ${count === 1 ? 'follower' : 'followers'}`;
};

/** "10:42" in the phone's own clock style. */
/** The title shown after a sender's name: the desk for admins, "Hirer" for hirers, nothing for other members. */
export const senderTitleOf = (role?: string | null): string => (role === 'admin' ? 'Global Opportunity Desk' : role === 'hirer' ? 'Hirer' : '');

/** The time on a channel row, as on WhatsApp: the clock time today, "Yesterday", then the date. Empty when there is no post yet. */
export const channelListTime = (iso?: string | null, now: Date = new Date()): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const timeOf = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
