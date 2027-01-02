import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { CategoryMap } from '../models/AdminPortal.js';
import { fetchWithTimeout } from './fetch.js';
import logger from './logger.js';
import { ensureListingMedia } from './wordpress-media.js';
import { toWordpressRecord } from './wordpress-payload.js';

const configured = (value) => value && !value.includes('placeholder');

/** Where the website's G.O.D plugin serves its admin routes, under the site's REST root. */
const PLUGIN_ADMIN_PATH = '/god/v1/admin';

/**
 * The base URL of the plugin's admin routes (`…/wp-json/god/v1/admin`), from WORDPRESS_SYNC_BASE_URL.
 * GOD-T95: production held the site's REST root (`https://globalopportunitydesk.com/wp-json`), so every push went to
 * `/wp-json/opportunities` and WordPress answered "No route was found". The REST root and the bare site address now
 * get the plugin path added; the full plugin base, or any other path, is used as written.
 * @param {string} rawBaseUrl the configured WORDPRESS_SYNC_BASE_URL
 * @returns {string} the base without a trailing slash
 */
export const wordpressAdminBaseUrl = (rawBaseUrl) => {
  const baseUrl = String(rawBaseUrl).trim().replace(/\/+$/, '');
  if (baseUrl.endsWith(PLUGIN_ADMIN_PATH)) return baseUrl;
  if (baseUrl.endsWith('/wp-json')) return `${baseUrl}${PLUGIN_ADMIN_PATH}`;
  if (new URL(baseUrl).pathname === '/') return `${baseUrl}/wp-json${PLUGIN_ADMIN_PATH}`;
  return baseUrl;
};

/**
 * The site's REST root (`…/wp-json`), from WORDPRESS_SYNC_BASE_URL: where the plugin's public routes
 * (`/god/v1/opportunities`) and the WordPress taxonomy routes live. A custom plugin base falls back to the site's `/wp-json`.
 * @param {string} rawBaseUrl the configured WORDPRESS_SYNC_BASE_URL
 * @returns {string} the REST root without a trailing slash
 */
export const wordpressRestRootUrl = (rawBaseUrl) => {
  const adminBase = wordpressAdminBaseUrl(rawBaseUrl);
  if (adminBase.endsWith(PLUGIN_ADMIN_PATH)) return adminBase.slice(0, -PLUGIN_ADMIN_PATH.length);
  return `${new URL(adminBase).origin}/wp-json`;
};

/** True when the WordPress setting is filled in with a real value (the .env.example placeholders don't count). */
export const isWordpressSettingSet = (value) => Boolean(value) && !String(value).includes('placeholder');

const syncUrl = (resource, wordpressId) => {
  const baseUrl = wordpressAdminBaseUrl(env.wordpressSyncBaseUrl);
  return wordpressId ? `${baseUrl}/${resource}/${wordpressId}` : `${baseUrl}/${resource}`;
};

/**
 * The error saved on a record when WordPress refuses a push. A missing route means the URL is wrong rather than the
 * record, so it names the URL and the setting to check instead of only WordPress's generic text.
 */
const wordpressErrorMessage = (url, response, payload) => {
  const message = payload.message || `WordPress returned ${response.status}`;
  const detail = payload.data?.allowed || payload.data?.choices || payload.data?.field || payload.data?.params;
  if (detail && typeof detail !== 'number') {
    return `${message} (${typeof detail === 'string' ? detail : JSON.stringify(detail)})`;
  }
  if (payload.code === 'rest_no_route') {
    return `${message} (${url}). Check WORDPRESS_SYNC_BASE_URL: it should be the plugin base, such as https://globalopportunitydesk.com/wp-json${PLUGIN_ADMIN_PATH}.`;
  }
  return message;
};

/**
 * The CategoryMap rows that translate app listing types to website categories. Read only when the database is
 * connected; without them the payload falls back to the default category names.
 */
const loadCategoryMappings = async (resource) => {
  if (resource !== 'opportunities' || mongoose.connection.readyState !== 1) return [];
  try {
    return await CategoryMap.find({ appCategory: { $ne: null } }).select('websiteCategory appCategory').lean();
  } catch (error) {
    logger.warn({ err: error }, 'WordPress sync: could not read the category map; using the default categories');
    return [];
  }
};

/**
 * The body of a push: the API record's id, its WordPress id once known, and the record in the plugin's field contract
 * (GOD-T95: the whole database record was refused with "Record fields must be scalar values.").
 */
const recordPayload = async (resource, document) => {
  // Listing images are uploaded to the WordPress media library first; their IDs go with the listing.
  const media = resource === 'opportunities' ? await ensureListingMedia(document) : {};
  const value = document.toJSON ? document.toJSON() : document;
  const categoryMappings = await loadCategoryMappings(resource);
  return {
    id: value._id?.toString(),
    wordpressId: value.wordpressSync?.wordpressId,
    record: toWordpressRecord(resource, value, { categoryMappings, media }),
  };
};

const saveSyncState = async (document, state) => {
  // Keep what is already there (the WordPress id, the listing's media IDs), from a Mongoose subdocument or a plain object.
  const previous = document.wordpressSync?.toObject?.() ?? document.wordpressSync ?? {};
  document.wordpressSync = { ...previous, ...state, lastAttemptAt: new Date() };
  await document.save();
};

/**
 * The website plugin turns a listing's country name into its own country code and refuses the whole listing when the
 * country is not on its list ("Use a country name or code from the GOD Track country list."). Seen 30 Nov 2026 with
 * Albania: since GOD-T98 the admin offers every country, and the website's list is much shorter.
 */
const isCountryRefusal = (response, payload) => response.status >= 400 && response.status < 500 && /\bcountry\b/i.test(String(payload?.message ?? ''));

/** One push of a record to the plugin. */
const postRecord = (url, body) => fetchWithTimeout(url, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${env.wordpressApiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  body: JSON.stringify(body),
}, 'WordPress sync');

export const syncToWordpress = async (resource, document) => {
  if (!configured(env.wordpressSyncBaseUrl) || !configured(env.wordpressApiKey)) {
    await saveSyncState(document, { status: 'pending', lastError: 'WordPress sync is not configured' });
    return { status: 'pending' };
  }

  try {
    const url = syncUrl(resource, document.wordpressSync?.wordpressId);
    const body = await recordPayload(resource, document);
    let response = await postRecord(url, body);
    let payload = await response.json().catch(() => ({}));
    // A country the website doesn't know must not keep the listing off the website: send it again without the country,
    // and say so on the listing (wordpressSync.note), where the admin's Website card shows it.
    let note;
    if (!response.ok && resource === 'opportunities' && body.record?.country && isCountryRefusal(response, payload)) {
      const { country, ...withoutCountry } = body.record;
      response = await postRecord(url, { ...body, record: withoutCountry });
      payload = await response.json().catch(() => ({}));
      if (response.ok) note = `The website does not know the country "${country}", so the listing was sent without a country.`;
    }
    if (!response.ok) throw new Error(wordpressErrorMessage(url, response, payload));
    const wordpressId = payload.wordpressId || payload.id || payload.data?.wordpressId || payload.data?.id || document.wordpressSync?.wordpressId;
    if (!wordpressId) throw new Error('WordPress sync response did not include a WordPress ID');
    await saveSyncState(document, {
      wordpressId: String(wordpressId),
      status: 'synced',
      lastError: undefined,
      note,
    });
    return { status: 'synced', wordpressId: document.wordpressSync.wordpressId, payload };
  } catch (error) {
    await saveSyncState(document, { status: 'failed', lastError: error.message });
    return { status: 'failed', error: error.message };
  }
};

export const deleteFromWordpress = async (resource, document) => {
  if (!configured(env.wordpressSyncBaseUrl) || !configured(env.wordpressApiKey) || !document.wordpressSync?.wordpressId) {
    return { status: 'pending' };
  }
  const response = await fetchWithTimeout(syncUrl(resource, document.wordpressSync.wordpressId), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${env.wordpressApiKey}` },
  }, 'WordPress sync');
  if (!response.ok) throw new Error(`WordPress delete failed with ${response.status}`);
  return { status: 'synced' };
};
