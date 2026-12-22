import { detailPictureOf, listingCoverOf } from '../src/lib/listing-image';

// Every published listing has a picture, but the list cards and event banners drew a letter or a plain purple block instead (GOD-T115).
describe('listing pictures', () => {
  const cover = 'https://api.example.com/uploads/cover.jpg';
  const logo = 'https://api.example.com/uploads/logo.png';

  it('shows the cover on a card, and the logo when there is no cover', () => {
    expect(listingCoverOf({ coverImage: cover, imageUrl: cover, organizationLogo: logo })).toBe(cover);
    expect(listingCoverOf({ organizationLogo: logo })).toBe(logo);
  });

  it('shows the whole logo on a detail page, and a filling cover when there is no logo', () => {
    expect(detailPictureOf({ coverImage: cover, organizationLogo: logo })).toEqual({ uri: logo, fit: 'contain' });
    expect(detailPictureOf({ coverImage: cover, imageUrl: cover })).toEqual({ uri: cover, fit: 'cover' });
  });

  it('reads the older field names too', () => {
    expect(listingCoverOf({ imageUrl: cover })).toBe(cover);
    expect(listingCoverOf({ image: cover })).toBe(cover);
    expect(detailPictureOf({ logoUrl: logo })).toEqual({ uri: logo, fit: 'contain' });
  });

  it('skips values that are not web addresses, so the card falls back to the letter', () => {
    expect(listingCoverOf({ coverImage: ' ', imageUrl: 'file:///tmp/x.jpg', image: 42 })).toBeNull();
    expect(listingCoverOf({ coverImage: '', imageUrl: ` ${cover} ` })).toBe(cover);
    expect(detailPictureOf({}).uri).toBeNull();
    expect(detailPictureOf(null).uri).toBeNull();
    expect(listingCoverOf(undefined)).toBeNull();
  });
});
