import { guideBannerOf, toGuideBlocks } from '../src/lib/career-guide';

// The career guide screen never showed the guide's banner, and a heading on a line of its own ("Before: choose a purpose") read as an
// ordinary paragraph.
describe('career guide layout', () => {
  it('uses the banner picture when the guide has one with a web address', () => {
    expect(guideBannerOf({ bannerImage: 'https://res.cloudinary.com/x/banner.jpg' })).toBe('https://res.cloudinary.com/x/banner.jpg');
    expect(guideBannerOf({ imageUrl: ' https://example.com/a.png ' })).toBe('https://example.com/a.png');
    expect(guideBannerOf({ bannerImage: '', coverImage: 'https://example.com/c.png' })).toBe('https://example.com/c.png');
    expect(guideBannerOf({ bannerImage: 'file:///tmp/x.jpg' })).toBeNull();
    expect(guideBannerOf({})).toBeNull();
    expect(guideBannerOf(null)).toBeNull();
  });

  it('reads a short line on its own as the heading of the paragraph after it', () => {
    const text = 'An event becomes valuable through what you learn.\n\nBefore: choose a purpose\n\nReview the programme.\nPrepare a short introduction.\n\nDuring: engage thoughtfully\n\nAttend sessions with a question in mind.';
    expect(toGuideBlocks(text)).toEqual([
      { heading: null, text: 'An event becomes valuable through what you learn.' },
      { heading: 'Before: choose a purpose', text: 'Review the programme.\nPrepare a short introduction.' },
      { heading: 'During: engage thoughtfully', text: 'Attend sessions with a question in mind.' },
    ]);
  });

  it('still reads a heading that starts its own paragraph', () => {
    expect(toGuideBlocks('Intro text.\n\n1. Keep it Concise\nOne page is enough.')).toEqual([
      { heading: null, text: 'Intro text.' },
      { heading: '1. Keep it Concise', text: 'One page is enough.' },
    ]);
  });

  it('keeps short sentences and a last short line as text', () => {
    expect(toGuideBlocks('Intro.\n\nKeep it short.\n\nMore text here.\n\nGood luck')).toEqual([
      { heading: null, text: 'Intro.' },
      { heading: null, text: 'Keep it short.' },
      { heading: null, text: 'More text here.' },
      { heading: null, text: 'Good luck' },
    ]);
  });

  it('handles Windows line breaks and empty text', () => {
    expect(toGuideBlocks('Intro.\r\n\r\nA heading\r\n\r\nBody.')).toEqual([
      { heading: null, text: 'Intro.' },
      { heading: 'A heading', text: 'Body.' },
    ]);
    expect(toGuideBlocks('')).toEqual([]);
  });
});
