// How a career guide's text is laid out on the guide screen. Guides are plain text written in the admin: paragraphs are separated by a
// blank line, and a section heading is a short line without a closing full stop, either on its own ("Before: choose a purpose") or
// as the first line of its paragraph ("1. Keep it Concise" followed by the text).

export type GuideBlock = { heading: string | null; text: string };

/** The longest line that is read as a heading. */
const HEADING_MAX = 60;

const looksLikeHeading = (line: string): boolean => line.length > 0 && line.length <= HEADING_MAX && !/[.!?:;,]$/.test(line);

/** Splits a guide's text into blocks, each with an optional heading. A heading on its own goes with the paragraph after it. */
export const toGuideBlocks = (content: string): GuideBlock[] => {
  const paragraphs = String(content ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  const blocks: GuideBlock[] = [];
  let pendingHeading: string | null = null;
  paragraphs.forEach((paragraph, index) => {
    const [first, ...rest] = paragraph.split('\n');
    const heading = first.replace(/^•\s*/, '').trim();
    const isLast = index === paragraphs.length - 1;

    // A single short line before more text is a heading for the next paragraph.
    if (rest.length === 0 && !isLast && index > 0 && looksLikeHeading(heading)) {
      if (pendingHeading) blocks.push({ heading: pendingHeading, text: '' });
      pendingHeading = heading;
      return;
    }
    if (rest.length > 0 && looksLikeHeading(heading) && !pendingHeading) {
      blocks.push({ heading, text: rest.join('\n') });
      return;
    }
    blocks.push({ heading: pendingHeading, text: paragraph });
    pendingHeading = null;
  });
  if (pendingHeading) blocks.push({ heading: pendingHeading, text: '' });
  return blocks;
};

/** The guide's banner picture, when it has one with a web address. */
export const guideBannerOf = (article: { bannerImage?: unknown; imageUrl?: unknown; coverImage?: unknown } | null | undefined): string | null => {
  const url = [article?.bannerImage, article?.imageUrl, article?.coverImage].find((value) => typeof value === 'string' && /^https?:\/\//i.test(value.trim()));
  return typeof url === 'string' ? url.trim() : null;
};
