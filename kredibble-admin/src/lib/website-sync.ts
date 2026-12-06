/**
 * The website copy of a curated listing (GOD-T112 follow-up, 28 Nov 2026).
 *
 * Every save of a curated listing is also sent to the website (WordPress, through the GOD Track plugin), and the listing's logo
 * and featured image are uploaded to the WordPress media library first. The API keeps how that went on the record:
 * `wordpressSync` (status, WordPress id, the last error) and `wordpressSync.media.lastError` for the pictures. A save also answers
 * with `sync`, the result of that one push. The admin used to show none of it, so a picture WordPress refused looked like a good
 * save: Thrive reached the website without its picture, and nobody saw why (27 Nov 2026).
 *
 * This module turns that record into what the admin says: the Website card on the listing page, and the note after a save or an
 * unpublish when the website did not get everything.
 */

export type WebsiteSyncState = "synced" | "pending" | "failed";

/** What the API keeps about a listing's website copy (`wordpressSync` on an opportunity record). */
export interface WordpressSyncRecord {
  wordpressId?: string;
  status?: string;
  lastAttemptAt?: string;
  lastError?: string;
  /** What the website left out of the last push that went through (a country not on its list). */
  note?: string;
  media?: { logoId?: number; coverId?: number; lastError?: string };
}

/** The result of one push, as a save answers it (`sync` on the response). */
export interface WordpressSyncResult {
  status?: string;
  wordpressId?: string;
  error?: string;
}

/** How a listing's website copy stands, as the admin shows it. */
export interface ListingWebsiteStatus {
  /** synced: the website has the latest save. pending: not sent (`reason` says why). failed: the website refused it. */
  state: WebsiteSyncState;
  /** The listing's id on WordPress, once it has one. */
  wordpressId?: string;
  /** Why it is pending or failed, as the API reported it. */
  reason?: string;
  /** Why the website refused the logo or the featured image. The listing itself may still have been sent. */
  pictureError?: string;
  /** What the website left out of a listing it took (a country not on its list); only for a synced listing. */
  note?: string;
  /** When the API last tried to send it (an ISO date and time). */
  lastAttemptAt?: string;
}

const STATES: ReadonlySet<string> = new Set<WebsiteSyncState>(["synced", "pending", "failed"]);

const pictureOrUndefined = (text: string | undefined) => (text ? pictureErrorText(text) : undefined);

/** The text, trimmed, or undefined when there is none. */
const filled = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value.trim() : undefined);

/**
 * The API writes one part per refused picture ("logo: <reason> cover: <reason>"). The logo and cover are often the same picture,
 * refused for the same reason, so that is said once: "logo and cover: <reason>".
 */
export function pictureErrorText(text: string): string {
  const same = /^logo: ([\s\S]+) cover: \1$/.exec(text);
  return same ? `logo and cover: ${same[1]}` : text;
}

/**
 * The website status of an opportunity record, or undefined when the API sent none (sample data, or an older answer).
 * The save's own result (`sync`) decides the state when it is there; the stored `wordpressSync` gives the rest.
 * A picture error is shown only when the listing was sent this time: a listing that was not sent kept the error of an
 * earlier attempt, which may no longer be true.
 */
export function websiteStatusOf(record: { wordpressSync?: WordpressSyncRecord | null; sync?: WordpressSyncResult | null }): ListingWebsiteStatus | undefined {
  const stored = record.wordpressSync ?? undefined;
  const state = filled(record.sync?.status) ?? filled(stored?.status);
  if (!state || !STATES.has(state)) return undefined;
  const websiteState = state as WebsiteSyncState;
  return {
    state: websiteState,
    wordpressId: filled(stored?.wordpressId) ?? filled(record.sync?.wordpressId),
    reason: websiteState === "synced" ? undefined : filled(record.sync?.error) ?? filled(stored?.lastError),
    pictureError: websiteState === "pending" ? undefined : pictureOrUndefined(filled(stored?.media?.lastError)),
    note: websiteState === "synced" ? filled(stored?.note) : undefined,
    lastAttemptAt: filled(stored?.lastAttemptAt),
  };
}

/** The API's reasons for not sending a listing, in the admin's words. Any other reason is shown as the API wrote it. */
const PENDING_REASONS: Record<string, string> = {
  "Awaiting opportunity vetting before WordPress publication": "it is sent once the listing is vetted.",
  "WordPress sync is not configured": "the connection to the website is not set up on the server.",
};

/**
 * The Website card's main line. `published` is the listing's own status here. A refused picture is named here too, so the line
 * never says "the latest changes" right above a picture that did not go.
 */
export function websiteSummary(status: ListingWebsiteStatus, published: boolean): string {
  if (status.state === "failed") return "The website was not updated. Save the listing again to try again.";
  if (status.state === "pending") {
    const reason = status.reason ? PENDING_REASONS[status.reason] ?? `${status.reason}.` : undefined;
    return reason ? `Not sent to the website yet: ${reason}` : "Not sent to the website yet.";
  }
  const except = status.pictureError ? ", except the picture" : "";
  return published
    ? `The website has the latest changes${except}.`
    : `The website has the latest changes as a draft${except}. It shows there once the listing is published.`;
}

const SEE_CARD = "The reason is under Website on the listing page.";

/**
 * The note after a save when the website did not get everything, or undefined when it did (or the listing is not meant to be
 * sent yet). Short on purpose: the full reason is on the listing page's Website card.
 */
export function websiteSaveProblem(title: string, status: ListingWebsiteStatus | undefined): string | undefined {
  if (!status) return undefined;
  if (status.state === "failed") return `${title} was saved, but the website was not updated. ${SEE_CARD}`;
  if (status.pictureError) return `${title} was saved and sent to the website, but its picture was not. ${SEE_CARD}`;
  return undefined;
}

/** The note after an unpublish the website did not hear about: the website may still show the listing. Undefined otherwise. */
export function websiteUnpublishProblem(title: string, status: ListingWebsiteStatus | undefined): string | undefined {
  if (status?.state !== "failed") return undefined;
  return `${title} was unpublished here, but the website was not updated, so it may still show the listing. ${SEE_CARD}`;
}
