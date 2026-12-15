import { indexCv } from './cv-match.js';
import logger from './logger.js';
import { readStoredFile, storedPathFromUrl } from './storage.js';

// A CV is a few pages. These limits keep an unusual file from tying up the server.
const MAX_PAGES = 10;
const MAX_CHARACTERS = 60_000;
const CACHE_SIZE = 200;

const readWithUnpdf = async (buffer) => {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { isEvalSupported: false });
  let text = '';
  for (let page = 1; page <= Math.min(pdf.numPages, MAX_PAGES) && text.length < MAX_CHARACTERS; page += 1) {
    const content = await (await pdf.getPage(page)).getTextContent();
    text += `${content.items.map((item) => item.str ?? '').join(' ')}\n`;
  }
  return text.slice(0, MAX_CHARACTERS);
};

let readPdf = readWithUnpdf;
const cache = new Map();

/** For tests: replace the PDF reader, or call with nothing to put the real one back. */
export const setPdfReader = (reader) => {
  readPdf = reader ?? readWithUnpdf;
  cache.clear();
};

/**
 * The indexed text of an uploaded CV, or null when no text can be read from it (a scan or a photo).
 * Kept in memory only, keyed by the file's address (a new upload gets a new address); nothing extra is stored in the database.
 * @param {string} resumeUrl
 */
export const readCv = async (resumeUrl) => {
  if (cache.has(resumeUrl)) return cache.get(resumeUrl);
  const stored = storedPathFromUrl(resumeUrl);
  if (!stored) return null;
  let cv;
  try {
    const file = await readStoredFile(stored);
    if (file.mime !== 'application/pdf') return null;
    const text = await readPdf(file.buffer);
    cv = text.trim().length >= 40 ? indexCv(text) : null;
  } catch (error) {
    logger.warn({ error: error.message }, 'CV text could not be read');
    return null;
  }
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value);
  cache.set(resumeUrl, cv);
  return cv;
};
