/**
 * Which picture a listing shows. The admin dashboard saves a cover (`coverImage`, copied to `imageUrl`) on every listing and an organisation logo
 * (`organizationLogo`, copied to `logoUrl`) on some; older events use `image`.
 */

type ListingPictures = Record<string, any> | null | undefined;

const COVER_FIELDS = ['coverImage', 'imageUrl', 'image'];
const LOGO_FIELDS = ['organizationLogo', 'logoUrl'];

const firstWebAddress = (item: ListingPictures, fields: string[]): string | null => {
  for (const field of fields) {
    const value = item?.[field];
    if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) return value.trim();
  }
  return null;
};

/** The picture for a card or a detail page: the cover, else the logo. Null when the listing has neither. */
export const listingCoverOf = (item: ListingPictures): string | null => firstWebAddress(item, [...COVER_FIELDS, ...LOGO_FIELDS]);

