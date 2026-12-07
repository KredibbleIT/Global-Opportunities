import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import { fetchWithTimeout } from './fetch.js';
import logger from './logger.js';

/**
 * Checks the ID token Google gives the app after "Continue with Google". Nothing the app says about the person is
 * believed: the token's signature (against Google's published keys), issuer, audience (our own client ID) and expiry
 * are verified here, and the name and email are read from the verified token.
 */
export const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const KEY_CACHE_MS = 60 * 60 * 1000;

let cache = { keys: new Map(), fetchedAt: 0 };

/** Tests swap in their own keys. */
export const clearGoogleKeyCache = () => {
  cache = { keys: new Map(), fetchedAt: 0 };
};

const unavailable = () => new ApiError(503, 'Google sign-in is not available right now. Please try again.', { expose: true });
const refused = () => new ApiError(401, 'Google sign-in failed. Please try again.');

/** Google's public key for `kid`, fetched again when the cache is old or does not have it (Google rotates keys). */
const publicKeyFor = async (kid) => {
  if (!cache.keys.has(kid) || Date.now() - cache.fetchedAt > KEY_CACHE_MS) {
    let keys;
    try {
      const response = await fetchWithTimeout(GOOGLE_CERTS_URL, {}, 'Google sign-in keys');
      if (!response.ok) throw new Error(`status ${response.status}`);
      ({ keys } = await response.json());
    } catch (error) {
      logger.error({ err: error.message }, 'Could not read Google sign-in keys');
      throw unavailable();
    }
    cache = {
      keys: new Map(keys.map((key) => [key.kid, crypto.createPublicKey({ key, format: 'jwk' })])),
      fetchedAt: Date.now(),
    };
  }
  return cache.keys.get(kid);
};

/**
 * @param {string} idToken
 * @returns {Promise<{ googleId: string, email: string, firstName: string, lastName: string, authoritative: boolean }>}
 *   `authoritative`: Google itself runs this mailbox (gmail.com or a Google Workspace domain), so it can be trusted to
 *   open an account that already exists with that address.
 */
export const verifyGoogleIdToken = async (idToken) => {
  const kid = jwt.decode(idToken, { complete: true })?.header?.kid;
  if (!kid) throw refused();
  const key = await publicKeyFor(kid);
  if (!key) throw refused();

  let claims;
  try {
    claims = jwt.verify(idToken, key, { algorithms: ['RS256'], audience: env.googleClientId, issuer: ISSUERS });
  } catch {
    throw refused();
  }
  if (!claims.sub || !claims.email || claims.email_verified !== true || !claims.exp) throw refused();

  const email = String(claims.email).trim().toLowerCase();
  const [first = '', ...rest] = String(claims.name ?? '').trim().split(/\s+/);
  return {
    googleId: String(claims.sub),
    email,
    firstName: String(claims.given_name || first).slice(0, 40),
    lastName: String(claims.family_name || rest.join(' ')).slice(0, 40),
    authoritative: email.endsWith('@gmail.com') || Boolean(claims.hd),
  };
};
