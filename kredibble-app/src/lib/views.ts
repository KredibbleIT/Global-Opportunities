import { request } from './api';

/** The line on a card: how many different people have opened the listing. */
export const viewedByLabel = (count: unknown): string => {
  const people = typeof count === 'number' && count > 0 ? count : 0;
  return `Viewed by ${people} ${people === 1 ? 'person' : 'people'}`;
};

/** Tells the server this listing was opened. It never gets in the way of reading: failures are ignored. */
export const recordView = (id: string): void => {
  Promise.resolve(request(`/opportunities/${encodeURIComponent(id)}/views`, { method: 'POST', body: JSON.stringify({ source: 'app' }) })).catch(() => {});
};
