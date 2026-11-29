import { env } from '../config/env.js';
import { Opportunity } from '../models/Platform.js';
import { ApiError } from '../utils/http.js';
import { fetchWithTimeout } from './fetch.js';
import { LISTING_IMAGE_FOLDER } from './listing-images.js';
import logger from './logger.js';
import { uploadBuffer } from './storage.js';
import { appTypeForWebsiteCategory } from './website-categories.js';
import { isWordpressSettingSet, wordpressRestRootUrl } from './wordpress-sync.js';

/**
 * Copy the website's listings into the app (GOD-T85, 28 Nov 2026).
 *
 * The website had 149 live listings and the app one: the website team posted straight into WordPress. The team chose to post
 * from the admin from now on (it already publishes to the website) and to copy the website's listings across once. The website
 * plugin offers no route the API can read listings from (its admin routes only accept pushes), so the copy reads what the
 * website shows anyone: the plugin's public list (`/wp-json/god/v1/opportunities`) and each listing's own page, whose markup
 * (`.god-single…`) the plugin writes the same way for every listing.
 *
 * Rules:
 * - A listing already in the app (its `wordpressSync.wordpressId`) is never copied again; a listing with no category the app
 *   can hold is skipped and reported. Running it again copies only what is still missing.
 * - Copied listings are published and vetted: they are already live on the website (the team's decision).
 * - Nothing is sent to the website while copying. Each copy is linked to its website post, so the next save in the admin
 *   updates that post instead of creating another one, and keeps the post's website category while the type is unchanged.
 * - The listing's picture and logo are downloaded into the app's storage. The website keeps its own copies; the next save
 *   in the admin uploads ours to WordPress like any other listing picture.
 * - The publish date is the month the listing's picture was uploaded to the website (in its address, /uploads/2026/10/),
 *   so the monthly "Opportunities published" target counts it in about the month it went live, not on the day of the copy.
 */

const WEBSITE_PAGE_SIZE = 50;
const WEBSITE_MAX_PAGES = 100;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const PAGE_CONCURRENCY = 3;
export const COPY_BATCH_LIMIT = 10;

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', eacute: 'é',
};

/** Text with HTML character references turned into the characters. */
export const decodeEntities = (value) =>
  String(value ?? '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED_ENTITIES[name.toLowerCase()] ?? whole);

/** The visible text of an HTML fragment, on one line. */
const textOf = (html) => decodeEntities(String(html ?? '').replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const SAFE_HREF = /^(https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i;
/** Tags whose content the app's formatting cannot hold; reported so staff know to check the listing. */
const UNSUPPORTED = new Set(['table', 'img', 'iframe', 'video', 'audio', 'figure', 'embed', 'object', 'form', 'blockquote', 'pre']);
const SKIP_CONTENT = new Set(['script', 'style', 'noscript', 'svg', 'template']);

/** Escapes the characters that would read as formatting marks in plain text. */
const escapeMarks = (text) => text.replace(/([\\*[\]])/g, '\\$1');

/**
 * A listing description in the website's HTML, written with the admin's formatting marks (lib/wordpress-payload.js
 * `descriptionHtml` is the reverse): paragraphs, line breaks, `#`–`###` headings (the website's h2–h4), bold, italic, links,
 * and bulleted or numbered lists. Anything else keeps its text and loses its markup; the tags that lose content are listed.
 * @param {string} html
 * Pictures in the description are left out of the text and listed in `images` (their addresses).
 * @returns {{ text: string, unsupported: string[], images: string[] }}
 */
export function htmlToRichText(html) {
  const lines = [];
  const unsupported = new Set();
  const images = [];
  let buffer = '';
  let block = null; // { kind: 'p' } | { kind: 'h', level } | { kind: 'li', prefix }
  const lists = []; // { tag, next }
  const marks = []; // { tag, start, href }
  let skipping = 0;
  let pendingGap = false; // a blank line is owed before the next block
  let lastClosed = null; // 'ol' when the last block was a numbered list (adjacent <ol>s are one list)
  let numberedNext = 1;

  const emit = (line) => {
    if (pendingGap && lines.length) lines.push('');
    pendingGap = false;
    lines.push(line);
  };
  const flushParagraph = () => {
    const parts = buffer.split('\n').map((part) => part.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
    buffer = '';
    if (!parts.length) return;
    // A paragraph line that starts like a heading or a bullet would turn into one: keep it as text.
    for (const part of parts) emit(/^[#-]/.test(part) ? `\\${part}` : part);
    pendingGap = true;
    lastClosed = null;
  };
  const closeItem = () => {
    if (block?.kind !== 'li') return;
    const text = buffer.replace(/\s+/g, ' ').trim();
    buffer = '';
    if (text) emit(`${block.prefix} ${text}`);
    block = null;
  };

  for (const token of String(html ?? '').matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g)) {
    const [whole, closing, rawTag, attributes, text] = token;
    if (whole.startsWith('<!--')) continue;
    const tag = rawTag?.toLowerCase();
    if (text !== undefined) {
      if (skipping) continue;
      buffer += escapeMarks(decodeEntities(text).replace(/\s+/g, ' '));
      continue;
    }
    if (SKIP_CONTENT.has(tag)) {
      if (!/\/\s*$/.test(attributes)) skipping += closing ? -1 : 1;
      skipping = Math.max(0, skipping);
      if (tag !== 'svg') unsupported.add(tag);
      continue;
    }
    if (skipping) continue;
    if (tag === 'img') {
      if (!closing) images.push(decodeEntities(/\bsrc\s*=\s*"([^"]*)"/i.exec(attributes)?.[1] ?? '').trim());
    } else if (UNSUPPORTED.has(tag)) {
      unsupported.add(tag);
    }

    if (tag === 'br') {
      buffer += block?.kind === 'li' ? ' ' : '\n';
    } else if (['p', 'div', 'section', 'article', 'header', 'footer', 'blockquote', 'pre', 'figure', 'table', 'tr'].includes(tag)) {
      if (block?.kind === 'li') {
        buffer += ' ';
      } else {
        flushParagraph();
      }
    } else if (/^h[1-6]$/.test(tag)) {
      if (!closing) {
        flushParagraph();
        block = { kind: 'h', level: Math.min(Math.max(Number(tag[1]) - 1, 1), 3) };
      } else if (block?.kind === 'h') {
        const text = buffer.replace(/\s+/g, ' ').trim();
        buffer = '';
        if (text) {
          emit(`${'#'.repeat(block.level)} ${text}`);
          pendingGap = true;
          lastClosed = null;
        }
        block = null;
      }
    } else if (tag === 'ul' || tag === 'ol') {
      if (!closing) {
        if (block?.kind === 'li') closeItem();
        else flushParagraph();
        // A numbered list straight after another one continues it (the website splits "1. … 2. …" into one <ol> per item).
        if (tag === 'ol' && lastClosed === 'ol' && !lists.length) pendingGap = false;
        else if (!lists.length) numberedNext = 1;
        lists.push({ tag });
      } else {
        closeItem();
        lists.pop();
        if (!lists.length) {
          pendingGap = true;
          lastClosed = tag;
        }
      }
    } else if (tag === 'li') {
      if (!closing) {
        closeItem();
        if (block?.kind !== 'li') flushParagraph();
        block = { kind: 'li', prefix: lists.at(-1)?.tag === 'ol' ? `${numberedNext++}.` : '-' };
      } else {
        closeItem();
      }
    } else if (['strong', 'b', 'em', 'i', 'a'].includes(tag)) {
      const mark = tag === 'b' ? 'strong' : tag === 'i' ? 'em' : tag;
      if (!closing) {
        const href = mark === 'a' ? decodeEntities(/\bhref\s*=\s*"([^"]*)"/i.exec(attributes)?.[1] ?? '').trim() : undefined;
        marks.push({ mark, start: buffer.length, href });
      } else {
        const index = marks.map((entry) => entry.mark).lastIndexOf(mark);
        if (index === -1) continue;
        const [{ start, href }] = marks.splice(index, 1);
        const inner = buffer.slice(start);
        const lead = inner.match(/^\s*/)[0];
        const trail = inner.match(/\s*$/)[0];
        const core = inner.trim();
        let wrapped = core;
        if (core && mark === 'strong') wrapped = `**${core}**`;
        else if (core && mark === 'em') wrapped = `*${core}*`;
        // Brackets and spaces in the address would end the link early in the admin's formatting: encode them.
        else if (core && mark === 'a' && SAFE_HREF.test(href)) wrapped = `[${core}](${href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20')})`;
        buffer = buffer.slice(0, start) + lead + wrapped + (core ? trail : '');
      }
    }
  }
  closeItem();
  flushParagraph();
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text, unsupported: [...unsupported].sort(), images: images.filter(Boolean) };
}

/** The inside of the first `<div>` whose class attribute is exactly `className`, with nested divs kept whole. */
const divInner = (html, className) => {
  const open = new RegExp(`<div\\s+class="${className}"[^>]*>`, 'i').exec(html);
  if (!open) return undefined;
  let depth = 1;
  const pattern = /<div\b[^>]*>|<\/div\s*>/gi;
  pattern.lastIndex = open.index + open[0].length;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    depth += match[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(open.index + open[0].length, match.index);
  }
  return undefined;
};

const FORMATS = [
  [/^online$/i, 'online'],
  [/^in[\s-]?person$/i, 'in-person'],
  [/^hybrid$/i, 'hybrid'],
];

/**
 * What a listing's public page shows, read from the plugin's markup.
 * @param {string} html the page
 * @returns {{ title?: string, organization?: string, location?: string, cost?: string, duration?: string,
 *   format?: string, descriptionHtml?: string, bannerUrl?: string, logoUrl?: string, applyUrl?: string }}
 * @throws {Error} when the page has no listing on it
 */
export function parseListingPage(html) {
  const page = String(html ?? '');
  if (!/class="god-single"/.test(page)) throw new Error('The page has no listing on it');
  const first = (pattern) => pattern.exec(page)?.[1];
  const orgLine = textOf(first(/<p\s+class="god-single__org"[^>]*>([\s\S]*?)<\/p>/i));
  const [organization, ...placeParts] = orgLine.split(' · ');
  const facts = [...(first(/<ul\s+class="god-facts"[^>]*>([\s\S]*?)<\/ul>/i) ?? '').matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((match) => textOf(match[1])).filter(Boolean);
  const format = facts.map((fact) => FORMATS.find(([pattern]) => pattern.test(fact))?.[1]).find(Boolean);
  const duration = facts.find((fact) => !FORMATS.some(([pattern]) => pattern.test(fact)) && !appTypeForWebsiteCategory(fact) && /\d|week|month|year|day|hour/i.test(fact));
  const applyLink = [...(divInner(page, 'god-applybar__actions') ?? '').matchAll(/<a\b([^>]*)>/gi)]
    .map((match) => match[1])
    .find((attributes) => /class="god-btn"/.test(attributes));
  return {
    title: textOf(first(/<h1\s+class="god-single__title"[^>]*>([\s\S]*?)<\/h1>/i)) || undefined,
    organization: organization?.trim() || undefined,
    location: textOf(first(/<p\s+class="god-single__loc"[^>]*>([\s\S]*?)<\/p>/i)) || placeParts.join(' · ').trim() || undefined,
    cost: textOf(first(/<span\s+class="god-pill god-pill--cost"[^>]*>([\s\S]*?)<\/span>/i)) || undefined,
    duration,
    format,
    descriptionHtml: divInner(page, 'god-single__body'),
    bannerUrl: decodeEntities(first(/<div\s+class="god-single__banner"[^>]*>\s*<img\b[^>]*?\ssrc="([^"]+)"/i) ?? '') || undefined,
    logoUrl: decodeEntities(first(/<span\s+class="god-logo god-logo--org"[^>]*>\s*<img\b[^>]*?\ssrc="([^"]+)"/i) ?? '') || undefined,
    applyUrl: decodeEntities(/\bhref="([^"]+)"/.exec(applyLink ?? '')?.[1] ?? '') || undefined,
  };
}

/** The month a website upload was made, from its address (`…/wp-content/uploads/2026/10/x.jpg`), as the 1st at noon UTC. */
export const uploadMonth = (url) => {
  const match = /\/wp-content\/uploads\/(\d{4})\/(\d{2})\//.exec(String(url ?? ''));
  if (!match) return undefined;
  const [year, month] = [Number(match[1]), Number(match[2])];
  if (year < 2000 || month < 1 || month > 12) return undefined;
  return new Date(Date.UTC(year, month - 1, 1, 12));
};

/** A WordPress thumbnail address (`logo-150x60.png`) as its original (`logo.png`). */
const originalImageUrl = (url) => url?.replace(/-\d+x\d+(\.[a-z0-9]+)(\?.*)?$/i, '$1');

const dateOnly = (value) => {
  if (!value) return undefined;
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

/** The website's REST root and site origin, or a 503 when the website is not set up. */
const websiteRoot = () => {
  if (!isWordpressSettingSet(env.wordpressSyncBaseUrl)) {
    throw new ApiError(503, 'The website is not connected: WORDPRESS_SYNC_BASE_URL is not set on the server', { expose: true });
  }
  const restRoot = wordpressRestRootUrl(env.wordpressSyncBaseUrl);
  return { restRoot, origin: new URL(restRoot).origin };
};

const RETRY_DELAY_MS = 1500;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One read from the website. A timeout, a network error or a server error (5xx) is tried once more after a short pause: on
 * 28 Nov 2026 the website answered slowly part-way through a full copy, and one slow page stopped the whole batch. Any
 * other answer (a 404) is final.
 */
const get = async (url, what, attempt = 1) => {
  let response;
  try {
    response = await fetchWithTimeout(url, { headers: { Accept: what === 'json' ? 'application/json' : '*/*' } }, 'Website copy');
  } catch (error) {
    if (attempt === 1) {
      await pause(RETRY_DELAY_MS);
      return get(url, what, 2);
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, `Could not reach the website at ${url}: ${error.message}`, { expose: true });
  }
  if (response.status >= 500 && attempt === 1) {
    await pause(RETRY_DELAY_MS);
    return get(url, what, 2);
  }
  if (!response.ok) throw new ApiError(503, `The website answered ${response.status} for ${url}`, { expose: true });
  return response;
};

/** How long a copy run reuses the website's list: each batch needs it, and reading all of it is the heaviest request. */
const LIST_REUSE_MS = 10 * 60 * 1000;
let listCache = null; // { restRoot, at, listings }

/** Forgets the website list read earlier, so the next copy reads it again (the preview always does). */
export const forgetWebsiteList = () => {
  listCache = null;
};

/** Every listing on the website's public list; `reuse` takes the copy read in the last ten minutes when there is one. */
async function fetchWebsiteList(restRoot, { reuse = false } = {}) {
  if (reuse && listCache && listCache.restRoot === restRoot && Date.now() - listCache.at < LIST_REUSE_MS) return listCache.listings;
  const listings = await readWebsiteList(restRoot);
  listCache = { restRoot, at: Date.now(), listings };
  return listings;
}

async function readWebsiteList(restRoot) {
  const items = [];
  for (let page = 1, pages = 1; page <= pages && page <= WEBSITE_MAX_PAGES; page += 1) {
    const payload = await (await get(`${restRoot}/god/v1/opportunities?per_page=${WEBSITE_PAGE_SIZE}&page=${page}`, 'json')).json().catch(() => ({}));
    items.push(...(Array.isArray(payload) ? payload : payload.items || []));
    pages = Number(payload.pages) || 1;
  }
  return items.filter((item) => item && item.id !== undefined && item.id !== null).map((item) => {
    const category = (Array.isArray(item.types) ? item.types : [item.types]).map((type) => decodeEntities(typeof type === 'object' && type ? type.name ?? type.slug : type ?? '')).find(Boolean);
    return {
      wordpressId: String(item.id),
      title: decodeEntities(item.title).trim(),
      excerpt: textOf(item.excerpt),
      organization: decodeEntities(item.org).trim() || undefined,
      deadline: item.deadline || undefined,
      applyUrl: item.apply_url || undefined,
      link: item.link || undefined,
      image: item.image || undefined,
      category,
      appType: category ? appTypeForWebsiteCategory(category) : undefined,
    };
  });
}

/**
 * What a copy would do now: the website's listings, those already in the app, those it would copy and those it skips.
 * The preview reads the website's list afresh; a copy batch (`reuse`) takes the one read in the last ten minutes.
 * @param {{ reuse?: boolean }} [options]
 * @returns {Promise<{ website: number, inApp: number, toCopy: Array<{ wordpressId: string, title: string, websiteCategory: string, appType: string }>,
 *   skipped: Array<{ wordpressId: string, title: string, reason: string }> }>}
 */
export async function planWebsiteCopy({ reuse = false } = {}) {
  const { restRoot } = websiteRoot();
  const listings = await fetchWebsiteList(restRoot, { reuse });
  const known = new Set((await Opportunity.find({ 'wordpressSync.wordpressId': { $in: listings.map((listing) => listing.wordpressId) } })
    .select('wordpressSync.wordpressId').lean()).map((record) => String(record.wordpressSync.wordpressId)));
  const plan = { website: listings.length, inApp: 0, toCopy: [], skipped: [], listings };
  for (const listing of listings) {
    if (known.has(listing.wordpressId)) {
      plan.inApp += 1;
    } else if (!listing.category) {
      plan.skipped.push({ wordpressId: listing.wordpressId, title: listing.title, reason: 'It has no category on the website.' });
    } else if (!listing.appType) {
      plan.skipped.push({ wordpressId: listing.wordpressId, title: listing.title, reason: `The app has no type for the website category "${listing.category}".` });
    } else {
      plan.toCopy.push({ wordpressId: listing.wordpressId, title: listing.title, websiteCategory: listing.category, appType: listing.appType });
    }
  }
  return plan;
}

/** Downloads one picture from the website into the app's storage; undefined (and a note) when it cannot. */
async function copyPicture(url, origin, notes) {
  if (!url) return undefined;
  let address;
  try {
    address = new URL(url);
  } catch {
    notes.push(`A picture address could not be read: ${url}`);
    return undefined;
  }
  // Only the website's own uploads: never fetch an address a page points somewhere else.
  if (address.origin !== origin || !address.pathname.startsWith('/wp-content/uploads/')) {
    notes.push(`A picture is not on the website, so it was left out: ${url}`);
    return undefined;
  }
  try {
    const response = await get(address.href, 'binary');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error('it is larger than 5 MB');
    const stored = await uploadBuffer(buffer, LISTING_IMAGE_FOLDER);
    return stored.secure_url;
  } catch (error) {
    notes.push(`A picture could not be copied (${address.pathname.split('/').pop()}): ${error.message}`);
    return undefined;
  }
}

/** Copies a picture at its original size (WordPress serves resized copies such as `logo-150x60.png`), else as the page shows it. */
async function copyBestPicture(url, origin, notes) {
  const original = originalImageUrl(url);
  if (!url || original === url) return copyPicture(url, origin, notes);
  const attempts = [];
  const stored = await copyPicture(original, origin, attempts) ?? await copyPicture(url, origin, attempts);
  if (!stored) notes.push(...attempts.slice(-1));
  return stored;
}

/** A picture's file name without WordPress's size suffix (`pan-300x196.jpg` → `pan.jpg`), to tell copies of one picture apart from others. */
const pictureName = (url) => String(url ?? '').split(/[?#]/)[0].split('/').pop().replace(/-\d+x\d+(?=\.[a-z0-9]+$)/i, '').toLowerCase();

/** Copies one website listing into the app. */
async function copyListing(listing, { origin, actorId }) {
  if (!listing.link || new URL(listing.link).origin !== origin) throw new Error('Its page is not on the website');
  const page = parseListingPage(await (await get(listing.link, 'html')).text());
  const notes = [];
  const bannerSource = page.bannerUrl || listing.image;
  const logoSource = page.logoUrl;
  const { text: description, unsupported, images } = htmlToRichText(page.descriptionHtml ?? '');
  if (unsupported.length) notes.push(`Its description had content the app cannot show (${unsupported.join(', ')}); check it before saving.`);
  // The website team usually repeats the listing's own picture inside the description; the app shows that one already.
  const own = new Set([bannerSource, logoSource, listing.image].filter(Boolean).map(pictureName));
  const others = [...new Set(images.map(pictureName))].filter((name) => name && !own.has(name));
  if (others.length) {
    notes.push(`Its description shows ${others.length === 1 ? 'a picture' : `${others.length} pictures`} the app cannot show (${others.join(', ')}); the website keeps ${others.length === 1 ? 'it' : 'them'} until the listing is saved in the admin.`);
  }
  const imageUrl = await copyBestPicture(bannerSource, origin, notes);
  const logoUrl = await copyBestPicture(logoSource, origin, notes);
  const publishedAt = uploadMonth(bannerSource) ?? uploadMonth(logoSource) ?? new Date();
  const organization = page.organization || listing.organization || 'Unknown organisation';
  const deadline = dateOnly(listing.deadline);
  const applyUrl = listing.applyUrl || page.applyUrl;
  const now = new Date();
  const record = new Opportunity({
    title: page.title || listing.title,
    type: listing.appType,
    company: organization,
    offeringOrganization: organization,
    location: page.location || 'Online',
    description: description || listing.excerpt || listing.title,
    ...(deadline ? { deadline, closesAt: deadline } : {}),
    ...(applyUrl ? { applyUrl, applicationUrl: applyUrl } : {}),
    costLabel: page.cost,
    durationLabel: page.duration,
    format: page.format,
    ...(imageUrl ? { imageUrl, coverImage: imageUrl } : {}),
    ...(logoUrl ? { logoUrl, organizationLogo: logoUrl } : {}),
    status: 'published',
    moderationStatus: 'published',
    vetted: true,
    vettedBy: actorId,
    vettedAt: publishedAt,
    vettedOn: publishedAt.toISOString().slice(0, 10),
    publishedAt,
    createdBy: actorId,
    wordpressSync: {
      wordpressId: listing.wordpressId,
      status: 'synced',
      lastAttemptAt: now,
      websiteCategory: listing.category,
      websiteCategoryType: listing.appType,
      copiedAt: now,
    },
  });
  await record.save();
  return { id: String(record._id), wordpressId: listing.wordpressId, title: record.title, notes };
}

let copying = false;

/**
 * Copies the next batch of website listings that are not in the app yet (at most `limit`, a few pages at a time), so one
 * request stays well inside the web server's time limit; the admin calls it again until nothing is left.
 * @param {object} options
 * @param {string} options.actorId the staff member copying (recorded as creator and vetter)
 * @param {number} [options.limit] listings to copy in this batch
 * @param {string[]} [options.exclude] website ids to leave out (ones that failed earlier in this run)
 * @returns {Promise<{ copied: object[], failed: object[], remaining: number, skipped: number }>}
 */
export async function copyWebsiteListings({ actorId, limit = COPY_BATCH_LIMIT, exclude = [] }) {
  if (copying) throw new ApiError(409, 'A copy from the website is already running. Wait for it to finish.', { expose: true });
  copying = true;
  try {
    const { origin } = websiteRoot();
    const plan = await planWebsiteCopy({ reuse: true });
    const excluded = new Set(exclude.map(String));
    const byId = new Map(plan.listings.map((listing) => [listing.wordpressId, listing]));
    const waiting = plan.toCopy.filter((entry) => !excluded.has(entry.wordpressId));
    const batch = waiting.slice(0, Math.max(1, Math.min(limit, 25)));
    const copied = [];
    const failed = [];
    for (let index = 0; index < batch.length; index += PAGE_CONCURRENCY) {
      const slice = batch.slice(index, index + PAGE_CONCURRENCY);
      const results = await Promise.allSettled(slice.map((entry) => copyListing(byId.get(entry.wordpressId), { origin, actorId })));
      results.forEach((result, position) => {
        const entry = slice[position];
        if (result.status === 'fulfilled') copied.push(result.value);
        else {
          logger.warn({ err: result.reason, wordpressId: entry.wordpressId }, 'Website copy: a listing could not be copied');
          failed.push({ wordpressId: entry.wordpressId, title: entry.title, reason: result.reason?.message || 'It could not be copied.' });
        }
      });
    }
    return { copied, failed, remaining: waiting.length - batch.length, skipped: plan.skipped.length };
  } finally {
    copying = false;
  }
}
