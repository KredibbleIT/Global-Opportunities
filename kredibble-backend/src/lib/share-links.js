import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { uploadBaseUrl } from './storage.js';
import { isWordpressSettingSet } from './wordpress-sync.js';

/**
 * Share links (GOD-T118): `https://<api>/s/<listing id>?ref=<ambassador code>`. The address is ours, so a click can be credited to the
 * ambassador before the person is forwarded; the website does not report its visits to the API, and it does not have every listing.
 */

const DEFAULT_WEBSITE = 'https://globalopportunitydesk.com';

/**
 * Programs that open a link to show a preview of it, not a person: chat and social apps, search engines and scripts. The browsers inside
 * chat apps are people ("… Telegram-Android/11.3"), and so are Cubot phones ("CUBOT NOTE 20"), so neither may match.
 */
const PREVIEW_AGENT = /(?<!cu)bot\b|crawl|spider|preview|externalhit|^whatsapp|^curl|^wget|^python|headless/i;

const websiteOrigin = () => (isWordpressSettingSet(env.wordpressSyncBaseUrl) ? new URL(env.wordpressSyncBaseUrl).origin : DEFAULT_WEBSITE);

/**
 * The link a person shares for a listing.
 * @param {string} opportunityId
 * @param {string | null | undefined} referralCode the sharer's code, when they are an ambassador
 * @returns {string}
 */
export const shareLinkFor = (opportunityId, referralCode) => {
  const url = new URL(`/s/${opportunityId}`, uploadBaseUrl());
  if (referralCode) url.searchParams.set('ref', referralCode);
  return url.toString();
};

/**
 * Where a share link sends the person: the listing's page on the website (with the code, which the website keeps), else the listing's own
 * application link, else the website's list of opportunities. Never an address taken from the request.
 * @param {object | null} opportunity a published listing, or null when there is none
 * @param {string | undefined} referralCode a code that belongs to an ambassador
 * @returns {string}
 */
export const shareDestination = (opportunity, referralCode) => {
  const wordpressId = String(opportunity?.wordpressSync?.wordpressId ?? '');
  if (/^[1-9]\d*$/.test(wordpressId)) {
    const page = new URL(websiteOrigin());
    page.searchParams.set('p', wordpressId);
    if (referralCode) page.searchParams.set('ref', referralCode);
    return page.toString();
  }
  const applyUrl = String(opportunity?.applyUrl || opportunity?.applicationUrl || '').trim();
  if (/^https?:\/\//i.test(applyUrl) && URL.canParse(applyUrl)) return applyUrl;
  return `${websiteOrigin()}/opportunities/`;
};

/** True when the request looks like an app making a preview of the link rather than a person opening it. */
export const isPreviewRequest = (req) => {
  const userAgent = req.get('user-agent');
  return req.method === 'HEAD' || !userAgent || PREVIEW_AGENT.test(userAgent);
};

/**
 * An id for "this person, today", so opening a link again does not count twice. It is a keyed hash that changes every day: neither the
 * address nor the browser can be read back from it, and it does not follow anyone from one day to the next.
 */
export const dailyVisitorId = (req, day = new Date().toISOString().slice(0, 10)) =>
  `share:${crypto.createHmac('sha256', env.jwtSecret).update(`${day}|${req.ip}|${req.get('user-agent') ?? ''}`).digest('hex').slice(0, 32)}`;
