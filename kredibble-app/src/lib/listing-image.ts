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

/** The picture for a list card or banner: the cover, else the logo. Null when the listing has neither. */
export const listingCoverOf = (item: ListingPictures): string | null => firstWebAddress(item, [...COVER_FIELDS, ...LOGO_FIELDS]);

/**
 * The picture beside the organisation's name on a detail page: the logo shown whole, else the cover filling the tile. No address when the
 * listing has neither.
 */
export const detailPictureOf = (item: ListingPictures): { uri: string | null; fit: 'contain' | 'cover' } => {
  const logo = firstWebAddress(item, LOGO_FIELDS);
  return logo ? { uri: logo, fit: 'contain' } : { uri: firstWebAddress(item, COVER_FIELDS), fit: 'cover' };
};
