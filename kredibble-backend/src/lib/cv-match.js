/**
 * How well a CV fits a listing, as a whole percentage.
 *
 * Runs on this server only: CV text is never sent to an outside service. The score compares four things, and a part the listing
 * says nothing about is left out of the average:
 *   - the words of the job title found in the CV (40)
 *   - how much the CV shows of the listing's field (35)
 *   - the skills the listing names that the CV also names (25)
 *   - the listing's country appearing in the CV (10)
 */

/** A listing below this is not called a match, so no percentage is shown for it. */
export const MATCH_THRESHOLD = 50;

const FIELDS = {
  software: ['software', 'developer', 'programming', 'javascript', 'typescript', 'python', 'java', 'react', 'node', 'api', 'git', 'html', 'css', 'mobile app', 'backend', 'frontend', 'database', 'cloud', 'devops', 'computer science'],
  data: ['data', 'analytics', 'sql', 'excel', 'statistics', 'power bi', 'tableau', 'visualisation', 'visualization', 'machine learning', 'research', 'dashboard', 'reporting'],
  design: ['design', 'figma', 'ux', 'ui', 'wireframe', 'prototype', 'illustrator', 'photoshop', 'user research', 'typography', 'graphic'],
  operations: ['operations', 'logistics', 'supply chain', 'procurement', 'inventory', 'project management', 'process improvement', 'coordination', 'scheduling', 'reporting'],
  marketing: ['marketing', 'social media', 'content', 'seo', 'campaign', 'brand', 'communications', 'copywriting', 'public relations', 'journalism'],
  finance: ['finance', 'accounting', 'audit', 'budget', 'bookkeeping', 'banking', 'economics', 'investment', 'tax'],
  health: ['health', 'public health', 'epidemiology', 'medicine', 'medical', 'nursing', 'clinical', 'pharmacy', 'nutrition', 'biology'],
  environment: ['climate', 'environment', 'sustainability', 'renewable energy', 'agriculture', 'conservation', 'ecology'],
  education: ['teaching', 'education', 'curriculum', 'tutoring', 'mentoring', 'training', 'lesson planning'],
  leadership: ['leadership', 'policy', 'governance', 'advocacy', 'community', 'volunteer', 'public administration', 'international relations'],
  law: ['law', 'legal', 'compliance', 'contract', 'litigation'],
  engineering: ['civil engineering', 'mechanical', 'electrical', 'engineering', 'autocad', 'manufacturing', 'construction'],
  people: ['human resources', 'recruitment', 'customer service', 'sales', 'customer support', 'negotiation'],
  technology: ['technology', 'innovation', 'digital', 'software', 'engineering', 'computer'],
};

/** Title words that say nothing about what the person has to be able to do. */
const GENERIC_TITLE_WORDS = [
  'junior', 'senior', 'graduate', 'intern', 'internship', 'trainee', 'assistant', 'officer', 'associate', 'manager', 'lead', 'head', 'fellow',
  'fellowship', 'scholarship', 'programme', 'program', 'grant', 'training', 'workshop', 'volunteer', 'mentorship', 'mentor', 'job', 'role',
  'opportunity', 'youth', 'africa', 'african', 'global', 'international', 'the', 'of', 'and', 'for', 'in', 'to', 'with', 'an', 'demo', 'fund',
  'award', 'call', 'application', 'summer', 'winter', 'annual', 'young', 'women', 'students', 'student',
];

/** Word forms that the endings below would not bring together. */
const SAME_WORD = { analyst: 'analy', analysis: 'analy', analytics: 'analy', analytical: 'analy', developer: 'develop', development: 'develop' };

const stem = (word) => {
  if (SAME_WORD[word]) return SAME_WORD[word];
  let out = word;
  if (out.length > 3 && out.endsWith('s') && !out.endsWith('ss')) out = out.slice(0, -1);
  if (SAME_WORD[out]) return SAME_WORD[out];
  for (const ending of ['ing', 'er', 'ment']) {
    if (out.length > ending.length + 3 && out.endsWith(ending)) { out = out.slice(0, -ending.length); break; }
  }
  if (out.length > 4 && out.endsWith('e')) out = out.slice(0, -1);
  return out;
};

const words = (text) => String(text ?? '')
  .replace(/<[^>]*>/g, ' ')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .split(/[^a-z0-9+#]+/)
  .filter(Boolean);

/** A text as ` word word word `, so one word or a phrase can be looked up with includes(). */
const indexText = (text) => ` ${words(text).map(stem).join(' ')} `;
const has = (index, term) => index.includes(` ${words(term).map(stem).join(' ')} `);

const GENERIC = new Set(GENERIC_TITLE_WORDS.map(stem));
const SKILLS = [...new Set(Object.values(FIELDS).flat())];

/** Prepares a CV's text once, to be scored against many listings. */
export const indexCv = (text) => {
  const index = indexText(text);
  return {
    index,
    fieldTerms: Object.fromEntries(Object.entries(FIELDS).map(([field, terms]) => [field, new Set(terms.filter((t) => has(index, t)).map(stem)).size])),
    experienced: /\b(senior|manager|head of|team lead)\b|\b([3-9]|[1-4][0-9])\+?\s*years\b/i.test(String(text)),
  };
};

const fieldsNamedIn = (index) => Object.keys(FIELDS).filter((field) => FIELDS[field].some((term) => has(index, term)));

/**
 * @param {ReturnType<typeof indexCv>} cv
 * @param {object} listing - title, description, eligibility, focusArea, level, sector, country
 * @returns {number | null} 50 to 100, or null when the CV does not fit
 */
export const scoreListing = (cv, listing) => {
  const titleIndex = indexText(`${listing.title ?? ''} ${listing.focusArea ?? ''} ${listing.sector ?? ''}`);
  const allIndex = indexText([listing.title, listing.focusArea, listing.sector, listing.level, listing.description, listing.eligibility].filter(Boolean).join(' . '));

  const titleWords = [...new Set(words(listing.title).map(stem))].filter((w) => !GENERIC.has(w) && !/^\d+$/.test(w));
  const titleShare = titleWords.length ? titleWords.filter((w) => cv.index.includes(` ${w} `)).length / titleWords.length : null;

  const titleFields = fieldsNamedIn(titleIndex);
  const fields = titleFields.length ? titleFields : fieldsNamedIn(allIndex);
  // Four different terms of a field in a CV is as strong as it gets.
  const fieldStrength = fields.length ? Math.max(...fields.map((field) => Math.min(cv.fieldTerms[field] / 4, 1))) : null;

  // Without something in common about the work itself, a country match alone must not count.
  if (!((fieldStrength ?? 0) >= 0.25 || (titleShare ?? 0) >= 0.5)) return null;

  const named = SKILLS.filter((skill) => has(allIndex, skill));
  const skillShare = named.length ? named.filter((skill) => has(cv.index, skill)).length / named.length : null;
  const countryShare = listing.country ? Number(has(cv.index, listing.country)) : null;

  const parts = [[40, titleShare], [35, fieldStrength], [25, skillShare], [10, countryShare]].filter(([, value]) => value !== null);
  let score = parts.reduce((sum, [weight, value]) => sum + weight * value, 0) / parts.reduce((sum, [weight]) => sum + weight, 0);
  if (/\b(senior|principal|director|head of)\b/i.test(String(listing.title)) && !cv.experienced) score *= 0.7;

  const percent = Math.round(score * 100);
  return percent >= MATCH_THRESHOLD ? percent : null;
};
