/**
 * Listings service: the curated (staff-made) listings of the Opportunities queue.
 *
 * One function per need; pages never touch the store or the seed directly. Everything lives in the shared
 * in-memory mock store (mock-store.ts), so the list, the detail page, the form, the KPIs and the Overview see the
 * same listings.
 *
 * In real mode (GOD-T31) the listings are the API's: a curated listing is an Opportunity a staff member created and no hirer owns
 * (isCuratedRecord). Writes wait for /admin/opportunities and resolve with what the server saved (a failure rejects; nothing changes);
 * the shared store only caches what the API returned, for the pages that read it. Mock mode: the shared store only.
 *
 * Rules kept here, not in the pages:
 * - Publishing needs a vetted listing; it sets status "published" and the published date.
 * - A published listing is always vetted (unvetting it, or unpublishing it, is handled by the callers).
 * - Vetting sets "vetted by" and "vetted on" together.
 * - A newly picked logo or featured image is uploaded first and the listing saves its link (the API refuses the picture itself:
 *   saved as base64 text, one listing weighed about 1.1 MB).
 */
import { getMockCollection, setMockCollection, subscribeMockStore } from "@/lib/mock-store";
import type { Listing, ListingFormat, ListingMetrics, ListingType } from "@/lib/mock-entities";
import type { StaffMember } from "@/lib/mock-entities";
import { websiteStatusOf } from "@/lib/website-sync";
import { isMockMode } from "./mock-mode";
import { orMissing, uploadableImageFile } from "./api-helpers";
import {
  createOpportunityApi,
  getAdminUser,
  getOpportunityById,
  getOpportunityMetricsApi,
  unpublishOpportunityApi,
  updateOpportunityApi,
  uploadListingImage,
  type OpportunityRecord,
} from "@/lib/api";

const MOCK_DELAY_MS = 300;
const afterDelay = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

/** Re-run a loader whenever listings (or anything else in the store) change. */
export const subscribeListings = subscribeMockStore;

/** Today as "YYYY-MM-DD" (local calendar day). */
export const todayIsoDate = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/** Convert backend OpportunityRecord to frontend Listing. */
export function toListing(record: OpportunityRecord): Listing {
  return {
    id: record.id,
    title: record.title,
    organisation: record.organisation || record.company || record.offeringOrganization || "",
    type: (record.type as ListingType) || "job",
    country: record.country || "",
    status: (record.status === "published" || record.moderationStatus === "published") ? "published" : "draft",
    vetted: Boolean(record.vetted),
    createdAt: record.createdAt ? record.createdAt.slice(0, 10) : todayIsoDate(),
    publishedAt: record.publishedAt ? record.publishedAt.slice(0, 10) : undefined,
    closesAt: record.closesAt || (record.deadline ? record.deadline.slice(0, 10) : ""),
    description: record.description || "",
    applyUrl: record.applyUrl || record.applicationUrl || record.applicationLink || "",
    costLabel: record.costLabel,
    format: (record.format as ListingFormat) || "online",
    location: record.location,
    eventAt: record.eventAt || record.eventDateTime,
    durationLabel: record.durationLabel,
    logoUrl: record.logoUrl || record.organizationLogo,
    imageUrl: record.imageUrl || record.coverImage,
    writerId: record.writerId || record.assignedWriterId,
    referralOnApply: Boolean(record.referralOnApply || record.referralCodeOnApply),
    inAppApply: Boolean(record.inAppApply),
    eligibility: record.eligibility,
    benefits: record.benefits,
    fundingType: record.fundingType ?? undefined,
    level: record.level,
    focusArea: record.focusArea,
    certificateOffered: record.certificateOffered,
    vettedById: record.vettedById || (record.vettedBy ? String(record.vettedBy) : undefined),
    vettedOn: record.vettedOn || (record.vettedAt ? record.vettedAt.slice(0, 10) : undefined),
    website: websiteStatusOf(record),
  };
}

/** The fields a person fills in on the form. The rest (id, dates, status, the website copy) is decided by the service and the API. */
export type ListingFields = Omit<Listing, "id" | "createdAt" | "publishedAt" | "status" | "website">;

/**
 * One listing, or undefined when the id is not a curated listing (it may be a hirer-submitted posting, or nothing).
 * Real mode asks the API only: a 404 is "not found", any other failure rejects so the page shows its error and Retry.
 * It never falls back to the store, which starts from the sample seed even with Mock data off (SEC-148).
 */
export async function loadListing(id: string): Promise<Listing | undefined> {
  if (isMockMode()) return afterDelay(getMockCollection("listings").find((listing) => listing.id === id));
  const res = await getOpportunityById(id).catch(orMissing<OpportunityRecord>);
  // only a curated listing (a hirer's posting has its own review page)
  if (!res?.id || !isCuratedRecord(res)) return undefined;
  const item = toListing(res);
  cacheListing(item);
  return item;
}

/**
 * The reach of one listing: views and applications, website versus app. Undefined when nothing was recorded.
 * Real mode: the API's answer, or undefined on a 404; any other failure rejects (SEC-148). The answer is cached only when
 * it changed: the listing page reloads on every store change, so caching the same figures again would reload it forever.
 */
export async function loadListingMetrics(id: string): Promise<ListingMetrics | undefined> {
  if (isMockMode()) return getMockCollection("listingMetrics").find((metrics) => metrics.listingId === id);
  const res = await getOpportunityMetricsApi(id).catch(orMissing<Awaited<ReturnType<typeof getOpportunityMetricsApi>>>);
  if (!res?.listingId) return undefined;
  const metrics: ListingMetrics = {
    listingId: id,
    views: res.views || { website: 0, app: 0 },
    applications: res.applications || { website: 0, app: 0 },
  };
  const existing = getMockCollection("listingMetrics");
  if (JSON.stringify(existing.find((m) => m.listingId === id)) !== JSON.stringify(metrics)) {
    setMockCollection("listingMetrics", [metrics, ...existing.filter((m) => m.listingId !== id)], { always: true });
  }
  return metrics;
}

/** Everyone who can be named as vetter or writer: active team members. */
export function listingStaff(): StaffMember[] {
  return getMockCollection("staff").filter((person) => person.status === "active");
}

/** The staff member who is signed in (the vetting default), or undefined when none is marked. */
export function currentStaffMember(): StaffMember | undefined {
  return getMockCollection("staff").find((person) => person.isCurrentUser);
}

/**
 * The people who can be named as vetter or writer. A listing stores a person's ACCOUNT id, so in real mode each team member is offered under
 * theirs (the API cannot keep a team-record id), and the signed-in person is always offered, with or without a team record.
 */
export function namablePeople(team: StaffMember[]): StaffMember[] {
  if (isMockMode()) return team;
  const people = team.flatMap((person) => (person.userId ? [{ ...person, id: person.userId }] : []));
  const me = getAdminUser();
  if (!me?.id || people.some((person) => person.id === me.id)) return people;
  const self: StaffMember = { id: me.id, name: me.name, email: me.email, roles: [], status: "active", joinedDate: "", title: "You" };
  return [self, ...people];
}

/** The vetter filled in when "Vetted" is ticked: the signed-in person. */
export const defaultVetterId = (team: StaffMember[]): string =>
  (isMockMode() ? (currentStaffMember()?.id ?? team[0]?.id) : getAdminUser()?.id) ?? "";

/** The account id for a chosen vetter or writer: one saved earlier as a team-record id is turned into that person's account id. */
export const accountId = (id: string, team: StaffMember[]): string => team.find((person) => person.id === id)?.userId ?? id;

/** A vetter's or writer's name, found by team record or account id; the signed-in person needs no team record. */
export const staffName = (id: string | undefined): string | undefined => {
  if (!id) return undefined;
  const person = getMockCollection("staff").find((member) => member.id === id || member.userId === id);
  if (person) return person.name;
  const me = isMockMode() ? null : getAdminUser();
  return me?.id === id ? me.name : undefined;
};

const write = (listings: Listing[]) => setMockCollection("listings", listings, { always: true });

/** GOD-T31: a staff-curated listing on the API is one a staff member created that no hirer owns (hirer postings set hirerId). */
export const isCuratedRecord = (record: Pick<OpportunityRecord, "createdBy" | "hirerId">): boolean => Boolean(record.createdBy) && !record.hirerId;

/**
 * Keeps the listings the API returned in this browser's store, so the detail page, the form and the queue show them at once.
 * Only a real change is written: every write notifies the store's subscribers, and the pages that subscribe reload, so writing the
 * same rows again would make them load forever (Insights and the listing page did, right after GOD-T31).
 */
export function cacheListings(listings: Listing[]): void {
  if (JSON.stringify(getMockCollection("listings")) === JSON.stringify(listings)) return;
  write(listings);
}

/** cacheListings for one listing: it replaces the cached copy of the same id (first in the list). */
export function cacheListing(listing: Listing): void {
  cacheListings([listing, ...getMockCollection("listings").filter((existing) => existing.id !== listing.id)]);
}

/** A database id. The form's vetter and writer come from the staff list, which can still be sample people (ids like "staff-1"). */
const isObjectId = (value: string | undefined): value is string => !!value && /^[0-9a-f]{24}$/i.test(value);

/** The body the API takes for a listing's fields. A vetter or writer that is not a real account is left out (the API refuses it). */
const apiBody = (fields: ListingFields, status: Listing["status"], publish: boolean) => ({
  title: fields.title,
  type: fields.type,
  company: fields.organisation,
  organisation: fields.organisation,
  location: fields.location || "Online",
  country: fields.country,
  description: fields.description,
  status,
  publish,
  vetted: fields.vetted,
  vettedById: isObjectId(fields.vettedById) ? fields.vettedById : undefined,
  vettedOn: fields.vettedOn,
  // Both names are sent, so that emptying the (optional) deadline clears it: the API only copies one onto the other when it has a value.
  closesAt: fields.closesAt,
  deadline: fields.closesAt,
  applyUrl: fields.applyUrl,
  costLabel: fields.costLabel,
  durationLabel: fields.durationLabel,
  format: fields.format,
  eventAt: fields.eventAt,
  logoUrl: fields.logoUrl,
  imageUrl: fields.imageUrl,
  writerId: isObjectId(fields.writerId) ? fields.writerId : undefined,
  referralOnApply: fields.referralOnApply,
  inAppApply: Boolean(fields.inAppApply),
  eligibility: fields.eligibility ?? "",
  benefits: fields.benefits ?? "",
  fundingType: fields.fundingType,
  level: fields.level ?? "",
  focusArea: fields.focusArea ?? "",
  certificateOffered: Boolean(fields.certificateOffered),
});

/** A picked picture (data: URL) is uploaded and replaced by its link; a link already saved is kept; no picture stays empty. */
async function imageLink(image: string | undefined, baseName: string): Promise<string | undefined> {
  if (!image || !image.startsWith("data:")) return image;
  return (await uploadListingImage(await uploadableImageFile(image, baseName))).url;
}

/** The form's fields with any newly picked logo or featured image uploaded first, so the listing saves links. */
async function withImageLinks(fields: ListingFields): Promise<ListingFields> {
  const [logoUrl, imageUrl] = await Promise.all([imageLink(fields.logoUrl, "listing-logo"), imageLink(fields.imageUrl, "listing-image")]);
  return { ...fields, logoUrl, imageUrl };
}

/**
 * Creates a listing as a draft, or published when `publish` is true (the form only allows that when vetted).
 * Real mode (GOD-T31): waits for POST /admin/opportunities and resolves with the listing as the server saved it (its real id), so it
 * survives a reload; a failure rejects and nothing is added. Mock mode: the shared store only.
 */
export async function createListing(fields: ListingFields, publish: boolean): Promise<Listing> {
  if (!isMockMode()) {
    const saved = toListing(await createOpportunityApi(apiBody(await withImageLinks(fields), publish ? "published" : "draft", publish)));
    cacheListing(saved);
    if (saved.status === "published") startMetrics(saved.id);
    return saved;
  }
  const today = todayIsoDate();
  const listing: Listing = {
    ...fields,
    id: `lst-new-${Date.now()}`,
    status: publish ? "published" : "draft",
    createdAt: today,
    publishedAt: publish ? today : undefined,
  };
  write([listing, ...getMockCollection("listings")]);
  if (publish) startMetrics(listing.id);
  return listing;
}

/**
 * Saves the form over an existing listing. `publish` moves a draft to published (and sets the published date).
 * Real mode: waits for PATCH /admin/opportunities/:id and resolves with what the server saved; a failure rejects and the listing is unchanged.
 */
export async function updateListing(id: string, fields: ListingFields, publish = false): Promise<Listing | undefined> {
  const current = getMockCollection("listings").find((listing) => listing.id === id);
  if (!current) return undefined;
  const publishing = publish && current.status !== "published";
  if (!isMockMode()) {
    const body = apiBody(await withImageLinks(fields), publish ? "published" : current.status, publish);
    const saved = toListing(await updateOpportunityApi(id, { ...body, fundingType: fields.fundingType ?? null }));
    cacheListing(saved);
    if (publishing) startMetrics(id);
    return saved;
  }
  const next: Listing = {
    ...current,
    ...fields,
    status: publish ? "published" : current.status,
    publishedAt: publishing ? todayIsoDate() : current.publishedAt,
  };
  write(getMockCollection("listings").map((listing) => (listing.id === id ? next : listing)));
  if (publishing) startMetrics(id);
  return next;
}

/**
 * Takes a published listing back to a draft (it stays vetted). Real mode: waits for the API and resolves with the listing as the
 * server saved it, its website status included (the website must hear about it too); a failure rejects and nothing changes.
 */
export async function unpublishListing(id: string): Promise<Listing | undefined> {
  if (!isMockMode()) {
    const saved = await unpublishOpportunityApi(id);
    const listing = saved?.id ? toListing(saved) : { ...getMockCollection("listings").find((existing) => existing.id === id)!, status: "draft" as const, publishedAt: undefined };
    cacheListing(listing);
    return listing;
  }
  write(
    getMockCollection("listings").map((listing) =>
      listing.id === id ? { ...listing, status: "draft" as const, publishedAt: undefined } : listing,
    ),
  );
  return getMockCollection("listings").find((listing) => listing.id === id);
}

/** A newly published listing starts with no views and no applications (a known zero, not an unknown). */
function startMetrics(id: string) {
  const existing = getMockCollection("listingMetrics");
  if (existing.some((metrics) => metrics.listingId === id)) return;
  setMockCollection(
    "listingMetrics",
    [...existing, { listingId: id, views: { website: 0, app: 0 }, applications: { website: 0, app: 0 } }],
    { always: true },
  );
}
