/**
 * The website's listing categories in the app's listing types (GOD-T85, 28 Nov 2026).
 *
 * The website files listings under its own category names ("Jobs & Internships", "COMPETITION", "Award"…). The app has a fixed
 * list of types (`opportunityTypes` in models/Platform.js), and the admin edits nine of them. The team chose to map the website's
 * extra categories onto the app's rather than add types: an Award is a grant (the app's "Awards, Grants & Funding"), and a
 * Conference or a Competition is an event (the app's "Events & Competitions", which the admin edits as an event).
 */

/** Website category name (lower case, entities decoded) → app listing type. */
const WEBSITE_CATEGORY_TYPES = Object.freeze({
  fellowship: 'fellowship',
  fellowships: 'fellowship',
  scholarship: 'scholarship',
  scholarships: 'scholarship',
  'jobs & internships': 'job',
  'jobs and internships': 'job',
  job: 'job',
  jobs: 'job',
  internship: 'internship',
  internships: 'internship',
  grant: 'grant',
  grants: 'grant',
  award: 'grant',
  awards: 'grant',
  'awards, grants & funding': 'grant',
  event: 'event',
  events: 'event',
  conference: 'event',
  conferences: 'event',
  competition: 'event',
  competitions: 'event',
  'events & competitions': 'event',
  'training & workshops': 'training',
  'training and workshops': 'training',
  training: 'training',
  trainings: 'training',
  workshop: 'training',
  workshops: 'training',
  volunteerism: 'volunteer',
  volunteering: 'volunteer',
  'volunteerism & community service': 'volunteer',
  mentorship: 'mentorship',
  'mentorship & career development': 'mentorship',
});

/** WordPress sends names HTML-escaped ("Jobs &amp; Internships"); compare plain text. */
const decodeEntities = (value) =>
  String(value ?? '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&');

/**
 * The app listing type for a website category name, or undefined when the app has no place for it.
 * @param {string} name a website category name, as the website sends it
 * @returns {string | undefined}
 */
export const appTypeForWebsiteCategory = (name) => {
  const key = decodeEntities(name).trim().replace(/\s+/g, ' ').toLowerCase();
  return key ? WEBSITE_CATEGORY_TYPES[key] : undefined;
};
