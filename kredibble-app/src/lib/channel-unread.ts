/** What the badge beside a channel says: the number of new posts, "99+" for more, or null when there is nothing new. */
export const unreadLabel = (count: number | null | undefined): string | null => {
  if (typeof count !== 'number' || !(count > 0)) return null;
  return count > 99 ? '99+' : String(count);
};
