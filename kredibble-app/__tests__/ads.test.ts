import { ADS, MAX_ADS, type Ad } from '../src/constants/ads';
import { adsFor, nextSlide, slideAt } from '../src/lib/ads';
import { isProject101, project101First, PROJECT_101_ROUTE } from '../src/lib/project-101';

const NOW = new Date(2027, 0, 2, 10);
const ids = (ads: Ad[]) => ads.map((ad) => ad.id);

describe('which ads a person sees', () => {
  it('shows the training ad to everyone, first', () => {
    expect(ids(adsFor(ADS, {}))).toEqual(['training-101']);
  });

  it('invites people only to what they can still ask for', () => {
    expect(ids(adsFor(ADS, { ambassadorSettled: false, expertSettled: false }))).toEqual(['training-101', 'ambassador', 'expert']);
    expect(ids(adsFor(ADS, { ambassadorSettled: true, expertSettled: false }))).toEqual(['training-101', 'expert']);
    expect(ids(adsFor(ADS, { ambassadorSettled: false }))).toEqual(['training-101', 'ambassador']);
  });

  it('never shows more than the limit', () => {
    const many = Array.from({ length: MAX_ADS + 3 }, () => ADS[0]);
    expect(adsFor(many, {})).toHaveLength(MAX_ADS);
  });

  it('gives every ad words for a screen reader, a button and somewhere to go', () => {
    for (const ad of ADS) {
      expect([ad.title, ad.text, ad.button].every((words) => words.trim().length > 0)).toBe(true);
      expect(ad.route.startsWith('/')).toBe(true);
    }
  });
});

describe('the position of the carousel', () => {
  it('reads the slide from the scroll position, and stays within the ads', () => {
    expect(slideAt(0, 350, 3)).toBe(0);
    expect(slideAt(352, 350, 3)).toBe(1);
    expect(slideAt(5000, 350, 3)).toBe(2);
    expect(slideAt(-40, 350, 3)).toBe(0);
    expect(slideAt(350, 0, 3)).toBe(0);
  });

  it('goes from the last ad back to the first', () => {
    expect(nextSlide(0, 3)).toBe(1);
    expect(nextSlide(2, 3)).toBe(0);
    expect(nextSlide(0, 0)).toBe(0);
  });
});

describe('the Training list opened from the 101 ad', () => {
  const bootcamp = { id: 'bootcamp', type: 'training', title: 'Digital Bootcamp 2026', company: 'Standard Chartered' };
  const session = { id: 'session', type: 'training', title: '101 Training Session: writing a CV', company: 'Global Opportunity Desk' };
  const byOrganisation = { id: 'by-org', type: 'training', title: 'Public speaking', company: 'Project 101' };
  const past = { id: 'past', type: 'training', title: '101 Training: networking', deadline: '2026-12-01' };

  it('recognises the sessions by title or organisation, and not other numbers', () => {
    expect([session, byOrganisation, past].every(isProject101)).toBe(true);
    expect(isProject101(bootcamp)).toBe(false);
    expect(isProject101({ title: 'Investing 101 for beginners' })).toBe(false);
  });

  it('puts open sessions first and keeps the order of the rest', () => {
    const result = project101First([bootcamp, session, past, byOrganisation], 'training', NOW);
    expect(result.items.map((item) => item.id)).toEqual(['session', 'by-org', 'bootcamp', 'past']);
    expect(result.hasSessions).toBe(true);
  });

  it('says there are none when nothing is posted, or only past ones', () => {
    expect(project101First([bootcamp], 'training', NOW).hasSessions).toBe(false);
    expect(project101First([past, bootcamp], 'training', NOW)).toMatchObject({ hasSessions: false });
  });

  it('opens the Training category', () => {
    expect(PROJECT_101_ROUTE).toContain('key=training');
  });
});
