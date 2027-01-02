import { MAX_ADS, type Ad } from '../constants/ads';

/** What is known about the person, for the ads that invite them to something. Left out until the server has answered. */
export type AdAudience = {
  /** False when they can still ask to become an ambassador; true when they are one or their request is waiting. */
  ambassadorSettled?: boolean;
  /** False when they can still ask to be listed as an expert; true when they are listed or their request is waiting. */
  expertSettled?: boolean;
};

/** The ads for this person: an invitation shows only when the person can still accept it, never to someone who already has or whose state is unknown. */
export function adsFor(ads: Ad[], audience: AdAudience): Ad[] {
  const canStillApply: Partial<Record<Ad['id'], boolean>> = {
    ambassador: audience.ambassadorSettled === false,
    expert: audience.expertSettled === false,
  };
  return ads.filter((ad) => canStillApply[ad.id] ?? true).slice(0, MAX_ADS);
}

/** The slide a scroll position shows, kept within the ads there are. */
export const slideAt = (offset: number, width: number, count: number): number =>
  width > 0 && count > 0 ? Math.min(Math.max(Math.round(offset / width), 0), count - 1) : 0;

/** The next slide; the last one goes back to the first. */
export const nextSlide = (current: number, count: number): number => (count > 0 ? (current + 1) % count : 0);
