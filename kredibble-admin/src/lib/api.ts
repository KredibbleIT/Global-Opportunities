import type { ScorecardPerson, CompositePoint } from "./scorecard";
import type { ShowcaseCategory, ShowcaseEntry, ShowcaseKind } from "./mock-entities";
import type { WordpressSyncRecord, WordpressSyncResult } from "./website-sync";

export type AuthRole = "admin" | "seeker" | "hirer";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AuthRole | string;
  roles?: string[];
  screens?: Partial<Record<string, "view" | "edit">>;
  staff?: {
    id: string;
    name: string;
    email: string;
    roles: string[];
    status: string;
  } | null;
};

export type SeekerProfile = {
  id: string;
  userId: string;
  fullName: string;
  name?: string;
  email: string;
  phone?: string;
  profession?: string;
  country?: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; name: string; email: string; avatarUrl?: string; verified: boolean; emailVerified: boolean; createdAt: string };
  applicationsCount?: number;
  savedCount?: number;
  /** "suspended" once an admin suspends the account (SEC-147); anything else is active. */
  status?: string;
  /** The Expert listing: none, pending, approved, rejected or hidden, and the average of the ratings people gave this seeker. */
  expertStatus?: string;
  expertRatingAverage?: number;
  expertRatingCount?: number;
};

export type HirerAccount = {
  id: string;
  userId: string;
  companyName: string;
  companyEmail: string;
  industry?: string;
  website?: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; name: string; email: string; avatarUrl?: string; verified: boolean; emailVerified: boolean; createdAt: string };
  postingsCount?: number;
  location?: string;
  recruiterName?: string;
  recruiterEmail?: string;
  overallStatus?: string;
  linkedVerificationId?: string;
  /** "suspended" once an admin suspends the account (SEC-147); anything else is active. */
  status?: string;
};

/** An app account's access as an admin sets it (SEC-147). */
export type AccountStatus = "active" | "suspended";

// Record types mirror the backend models in kredibble-backend/src/models/.
// Keep them in step: a field that isn't on the model never arrives.

export type EventRecord = {
  id: string;
  title: string;
  hirer: string;
  location: string;
  dateTime: string;
  capacity: number;
  attendeesCount: number;
  status: string;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GrantRecord = {
  id: string;
  title: string;
  hirer: string;
  sector: string;
  fundingPool: number;
  allocated: number;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type GrantApplicationRecord = {
  id: string;
  grantId: string;
  applicantName: string;
  requestedAmount: number;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type ArticleRecord = {
  id: string;
  title: string;
  category: string;
  duration?: string;
  summary: string;
  content: string;
  status: string;
  /** GOD-T73: when a scheduled article publishes itself (ISO); null when not scheduled. */
  publishAt?: string | null;
  bannerImage?: string;
  createdAt: string;
  updatedAt: string;
};

export type ArticleInput = Pick<ArticleRecord, "title" | "category" | "summary" | "content" | "status"> &
  Partial<Pick<ArticleRecord, "duration" | "bannerImage" | "publishAt">>;

/**
 * Staff-portal roles: the values `requirePortalRoles` checks in
 * kredibble-backend/src/routes/admin-api.js. A role outside this list grants nothing.
 */
export const STAFF_ROLES = [
  "Desk Lead",
  "Admin Support",
  "Writer",
  "Opportunities Officer",
  "Partnerships Officer",
  "Training and Capacity Development Officer",
  "Database Officer",
  "Communications Officer",
  "Social Media Manager",
  "Country Lead",
] as const;

export type StaffMember = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  status: string;
  joinedDate?: string;
  createdAt: string;
  updatedAt: string;
};

export type ChannelRecord = {
  id: string;
  name: string;
  category: string;
  owner?: string;
  bio?: string;
  avatar?: string;
  visibility: "public" | "private";
  // BE-023: stakeholder segments this channel is visible to.
  segments?: ("general" | "ambassador")[];
  status: string;
  /** How many people follow it (active members), counted by the server. */
  memberCount?: number;
  /** Posts in the app's feed; the group chat is not counted. */
  postsCount: number;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ChannelPost = {
  id: string;
  channelId: string;
  authorName: string;
  authorId?: { id: string; name: string; email: string; avatarUrl?: string } | string | null;
  title?: string;
  body: string;
  images?: string[];
  /** The single picture of an older post. */
  bannerImage?: string;
  videoUrl?: string;
  link?: string;
  linkText?: string;
  date?: string;
  flagged: boolean;
  createdAt: string;
};

export type ReportRecord = {
  id: string;
  targetType: string;
  targetLabel?: string;
  reporterName?: string;
  reason: string;
  details?: string;
  date?: string;
  status: string;
  linkedChannelId?: string;
  createdAt: string;
  updatedAt: string;
};

export type CompanyVerification = {
  id: string;
  hirerId?: string;
  name: string;
  industry?: string;
  companySize?: string;
  location?: string;
  website?: string;
  companyEmail?: string;
  recruiterName?: string;
  recruiterRole?: string;
  recruiterEmail?: string;
  submittedDate?: string;
  overallStatus: string;
  createdAt: string;
  updatedAt: string;
};

export type VerificationDoc = {
  id: string;
  companyId: string;
  verificationCaseId?: string;
  key: string;
  label?: string;
  fileName?: string;
  status: string;
};

export type OpportunityRecord = {
  id: string;
  /** Set on a hirer's own posting (the HirerAccount or User id). A staff-curated listing has none. */
  hirerId?: string | null;
  /** The staff member who created a curated listing (a hirer's posting may carry it too, alongside hirerId). */
  createdBy?: string | null;
  title: string;
  type: string;
  company: string;
  organisation?: string;
  offeringOrganization?: string;
  organizationLogo?: string;
  logoUrl?: string;
  imageUrl?: string;
  coverImage?: string;
  images?: string[];
  location: string;
  description: string;
  workType?: string;
  salary?: string;
  date?: string;
  eventAt?: string;
  eventDateTime?: string;
  eventRegion?: string;
  eventCategory?: string;
  grantBudgetRange?: string;
  grantSector?: string;
  deadline?: string;
  closesAt?: string;
  eligibility?: string;
  benefits?: string;
  fundingType?: string | null;
  level?: string;
  focusArea?: string;
  certificateOffered?: boolean;
  applicationUrl?: string;
  applicationLink?: string;
  applyUrl?: string;
  costLabel?: string;
  durationLabel?: string;
  format?: string;
  country?: string;
  applicantsCount: number;
  status?: string;
  publish?: boolean;
  moderationStatus: string;
  vetted: boolean;
  vettedBy?: string;
  vettedById?: string;
  vettedByName?: string;
  vettedAt?: string;
  vettedOn?: string;
  publishedAt?: string;
  writerId?: string;
  assignedWriterId?: string;
  writerName?: string;
  referralOnApply?: boolean;
  referralCodeOnApply?: boolean;
  inAppApply?: boolean;
  views?: { website: number; app: number };
  applications?: { website: number; app: number };
  /** SEC-151: set only while the posting is rejected. The code is one of REJECTION_REASONS; the label is what the hirer reads. */
  rejectionReason?: string;
  rejectionReasonLabel?: string;
  rejectionNote?: string;
  rejectedAt?: string;
  /** SEC-151: who posted it (GET /admin/opportunities/:id and the PATCH answer); null for a staff-curated listing. */
  hirer?: PostingHirerRecord | null;
  /** How the website copy stands: status, WordPress id, the last error, and the pictures' error (media.lastError). */
  wordpressSync?: WordpressSyncRecord | null;
  /** Only on a save's answer (create, edit, unpublish): the result of the push to the website that save made. */
  sync?: WordpressSyncResult | null;
  createdAt: string;
  updatedAt: string;
};

/** The hirer behind a posting, as the review page shows it (SEC-151). */
export type PostingHirerRecord = {
  accountId: string;
  userId: string | null;
  companyName: string;
  recruiterName?: string;
  email?: string;
  phone?: string;
  verificationStatus: "verified" | "pending" | "rejected" | "not_submitted";
};

export type AnalyticsSummary = {
  seekers: { total: number; active: number };
  hirers: { total: number; verified: number };
  applications: { total: number };
  reports: { total: number; open: number };
  opportunitiesByType: { type: string; count: number }[];
};

export type UploadResult = { url: string; publicId: string; folder: string };

export type PaginatedResponse<T> = {
  data: T[];
  meta: { page: number; limit: number; total: number; pages: number };
};

export type AuthResponse = {
  user: AuthUser;
};

export type Paginated<T> = { data: T[]; meta: { page: number; limit: number; total: number; pages: number } };

const getApiUrl = () => {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!envUrl) return "http://localhost:4000/api/v1";

  // Same-origin path (the API_PROXY_TARGET rewrite in next.config.ts): requests
  // go to the dashboard's own origin, so they inherit its HTTPS.
  if (envUrl.startsWith("/")) return envUrl.replace(/\/$/, "");

  // SEC-016: In production, reject non-HTTPS URLs
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && !envUrl.startsWith('https://')) {
    throw new Error('SEC-016: NEXT_PUBLIC_API_URL must use https:// in production');
  }

  if (envUrl.includes(".") && !envUrl.startsWith("http")) {
    return `https://${envUrl.replace(/\/$/, "")}`;
  }

  return envUrl.replace(/\/$/, "");
};

export const API_BASE_URL = getApiUrl();

const USER_KEY = "kredibble_admin_user";

const getStoredUser = () =>
  typeof window === "undefined" ? null : window.localStorage.getItem(USER_KEY);

export const hasAdminSession = () => Boolean(getStoredUser());

// Frontend-only read of the user saved at login (used by the top bar and the role context).
// Returns null when there is no session or the stored value is unreadable.
export const getAdminUser = (): AuthUser | null => {
  const raw = getStoredUser();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
};

export const saveAdminUser = (user: AuthUser) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const clearAdminSession = () => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(USER_KEY);
};

const defaultFetchOpts: RequestInit = {
  credentials: "include", // send/receive httpOnly cookies
  headers: { "Content-Type": "application/json" },
};

/**
 * Error thrown for any non-2xx API response. Keeps the server message as `message` (unchanged behaviour)
 * and adds the HTTP status and, for 429 responses, the Retry-After value in seconds so the UI can react.
 */
export class ApiError extends Error {
  status: number;
  retryAfter?: number;
  /** The whole error response, for the few callers that read more than the message (a 409's duplicate record). */
  details?: unknown;

  constructor(message: string, status: number, retryAfter?: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfter = retryAfter;
    this.details = details;
  }
}

let isRefreshing = false;
let refreshPromise: Promise<AuthResponse> | null = null;

async function refreshAdminSession(): Promise<AuthResponse> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }
  isRefreshing = true;
  refreshPromise = (async () => {
    const response = await fetch(`${API_BASE_URL}/auth/admin/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      clearAdminSession();
      throw new Error(payload?.error?.message || "Session expired");
    }
    saveAdminUser(payload.data.user);
    return payload.data as AuthResponse;
  })();
  try {
    return await refreshPromise;
  } finally {
    isRefreshing = false;
    refreshPromise = null;
  }
}

async function requestPayload<P>(path: string, init: RequestInit = {}, retried = false): Promise<P> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...defaultFetchOpts,
    ...init,
    // A FormData body sets its own multipart Content-Type, boundary included.
    headers: isForm ? { ...init.headers } : { ...defaultFetchOpts.headers, ...init.headers },
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    // On 401, try to refresh once and retry
    // A 401 from the LOGIN call means wrong credentials, not an expired session: show the server's message.
    if (response.status === 401 && !retried && !path.startsWith("/auth/admin/login")) {
      await refreshOrSignOut();
      return requestPayload<P>(path, init, true);
    }
    throw apiErrorFrom(response, payload);
  }

  return payload as P;
}

/** One refresh after a 401; a failed refresh signs the admin out. */
async function refreshOrSignOut(): Promise<void> {
  try {
    await refreshAdminSession();
  } catch {
    clearAdminSession();
    throw new Error("Session expired, please log in again");
  }
}

/** The ApiError for a non-2xx response: the server's message, the status, and Retry-After for a 429. */
function apiErrorFrom(response: Response, payload: { error?: { message?: string } } | null): ApiError {
  const errorMsg = payload?.error?.message || `Request failed with status ${response.status}`;
  const retryAfter = Number(response.headers.get("Retry-After"));
  return new ApiError(errorMsg, response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined, payload ?? undefined);
}

/**
 * A response that is not JSON (a CSV download), as text. Errors are JSON like everywhere else and become an ApiError;
 * an expired session is refreshed once, as for `request`. Note: decoding drops a leading byte-order mark.
 */
export async function requestText(path: string, init: RequestInit = {}, retried = false): Promise<string> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...defaultFetchOpts,
    ...init,
    headers: { ...defaultFetchOpts.headers, ...init.headers },
  });
  if (response.ok) return response.text();
  const payload = await response.json().catch(() => null);
  if (response.status === 401 && !retried) {
    await refreshOrSignOut();
    return requestText(path, init, true);
  }
  throw apiErrorFrom(response, payload);
}

/** One record or action result: the response's `data`. Bodyless responses (204) give `undefined`. */
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const payload = await requestPayload<{ data: T } | null>(path, init);
  return payload?.data as T;
}

/** A paginated list: keeps `meta` (page counts), which `request` drops. */
export async function requestPage<T>(path: string): Promise<Paginated<T>> {
  const payload = await requestPayload<Paginated<T>>(path);
  return { data: payload.data, meta: payload.meta };
}

/**
 * Asks the API who is signed in (GET /auth/admin/me) and saves the answer, with the staff roles and screens, as the
 * session user. Returns null and clears the session when the API refuses (no session, a suspended or removed staffer).
 */
export const checkAdminSession = async (): Promise<AuthUser | null> => {
  try {
    const data = await request<AuthUser>("/auth/admin/me");
    saveAdminUser(data);
    return data;
  } catch {
    clearAdminSession();
    return null;
  }
};

/** The platform counts the Overview and the sidebar pills read (GET /dashboard/summary). */
export const getDashboardSummary = async <T = Record<string, unknown>>() => {
  return request<T>("/dashboard/summary");
};

/** The desk dashboard: month KPIs against targets, priorities, trend and pipeline (GET /admin/dashboard). */
export const getAdminDashboard = async <T = Record<string, unknown>>(month?: string) => {
  const query = month ? `?month=${month}` : "";
  return request<T>(`/admin/dashboard${query}`);
};

/** BE-004: The 10 KPI cards for a month with value, target, pro-rated target, pace, and status (GET /admin/kpis). */
export const getKpiCardsApi = async <T = Record<string, unknown>>(month?: string, today?: string) => {
  const params = new URLSearchParams();
  if (month) params.set("month", month);
  if (today) params.set("today", today);
  const query = params.toString() ? `?${params.toString()}` : "";
  return request<T>(`/admin/kpis${query}`);
};

/** BE-004: Ranked priority KPIs sorted by lowest attainment against pro-rated target (GET /admin/kpis/priorities). */
export const getKpiPrioritiesApi = async <T = Record<string, unknown>>(month?: string, count?: number, today?: string) => {
  const params = new URLSearchParams();
  if (month) params.set("month", month);
  if (count) params.set("count", String(count));
  if (today) params.set("today", today);
  const query = params.toString() ? `?${params.toString()}` : "";
  return request<T>(`/admin/kpis/priorities${query}`);
};

/** BE-004: 6-month historical trend series across KPIs (GET /admin/kpis/trend). */
export const getKpiTrendApi = async <T = Record<string, unknown>>(params?: { month?: string; kpi?: string; months?: number; today?: string }) => {
  const search = new URLSearchParams();
  if (params?.month) search.set("month", params.month);
  if (params?.kpi) search.set("kpi", params.kpi);
  if (params?.months) search.set("months", String(params.months));
  if (params?.today) search.set("today", params.today);
  const query = search.toString() ? `?${search.toString()}` : "";
  return request<T>(`/admin/kpis/trend${query}`);
};

export const getVerifications = async <T = Record<string, unknown>>(status?: string) => {
  const query = status ? `?status=${status}` : "";
  return request<T[]>(`/admin/verification/companies${query}`);
};

export const updateVerificationStatus = async (companyId: string, status: string) => {
  return request<Record<string, unknown>>(`/admin/verification/companies/${companyId}`, {
    method: "PATCH",
    body: JSON.stringify({ overallStatus: status }),
  });
};

export const getOpportunities = async <T = Record<string, unknown>>(status?: string) => {
  const query = status ? `?status=${status}` : "";
  return request<T[]>(`/admin/opportunities${query}`);
};

/** One page of the admin opportunities list (use with fetchAll to read them all). */
export const getOpportunitiesPage = async (params: { status?: string; page: number; limit: number }) => {
  const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
  if (params.status) query.set("status", params.status);
  return requestPage<OpportunityRecord>(`/admin/opportunities?${query.toString()}`);
};

export const loginAdmin = async (email: string, password: string) => {
  const session = await request<AuthResponse>("/auth/admin/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (session.user.role !== "admin" && !session.user.role.toLowerCase().includes("admin")) {
    throw new Error("This account does not have admin access");
  }

  saveAdminUser(session.user);
  // SEC-136: the session role is "admin" for every staff member, so it says nothing about their screens. The staff
  // roles come from /auth/admin/me, which refuses anyone with no roles (a suspended or invited staff record).
  if (!(await checkAdminSession())) {
    throw new Error("This account does not have admin access");
  }
  return session;
};

export const logoutAdmin = async () => {
  await request("/auth/admin/logout", { method: "POST" });
  clearAdminSession();
};

// Seekers
export const getSeekers = async (params?: { page?: number; limit?: number; q?: string; verified?: boolean }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.verified !== undefined) query.set("verified", String(params.verified));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<SeekerProfile>(`/admin/seekers${queryString}`);
};

export const getSeekerById = async <T = SeekerProfile>(id: string) => {
  return request<T>(`/admin/seekers/${id}`);
};

/** SEC-147: suspend (signs them out everywhere, blocks sign-in) or reinstate a seeker's account. */
export const setSeekerStatus = async (id: string, status: AccountStatus) => {
  return request<{ id: string; status: AccountStatus }>(`/admin/seekers/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
};

// Hirers
export const getHirers = async (params?: { page?: number; limit?: number; q?: string; verified?: boolean }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.verified !== undefined) query.set("verified", String(params.verified));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<HirerAccount>(`/admin/hirers${queryString}`);
};

export const getHirerById = async <T = HirerAccount>(id: string) => {
  return request<T>(`/admin/hirers/${id}`);
};

/** SEC-147: suspend (signs them out everywhere, blocks sign-in) or reinstate a hirer's account. */
export const setHirerStatus = async (id: string, status: AccountStatus) => {
  return request<{ id: string; status: AccountStatus }>(`/admin/hirers/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
};

// Events
export const getEvents = async (params?: { page?: number; limit?: number; q?: string; type?: string; status?: string; country?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.type) query.set("type", params.type);
  if (params?.status) query.set("status", params.status);
  if (params?.country) query.set("country", params.country);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<EventRecord>(`/admin/events${queryString}`);
};

export const getEventById = async <T = EventRecord>(id: string) => {
  return request<T>(`/admin/events/${id}`);
};

// Grants
export const getGrants = async (params?: { page?: number; limit?: number; q?: string; status?: string; sector?: string; grantType?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.status) query.set("status", params.status);
  if (params?.sector) query.set("sector", params.sector);
  if (params?.grantType) query.set("grantType", params.grantType);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<GrantRecord>(`/admin/grants${queryString}`);
};

export const getGrantById = async <T = GrantRecord>(id: string) => {
  return request<T>(`/admin/grants/${id}`);
};

// Articles
export const getArticles = async (params?: { page?: number; limit?: number; q?: string; status?: string; category?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ArticleRecord>(`/admin/articles${queryString}`);
};

export const getArticleById = async <T = ArticleRecord>(id: string) => {
  return request<T>(`/admin/articles/${id}`);
};

// Staff
export const getStaff = async (params?: { page?: number; limit?: number; q?: string; role?: string; status?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.role) query.set("role", params.role);
  if (params?.status) query.set("status", params.status);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<StaffMember>(`/admin/staff${queryString}`);
};

export const getStaffById = async <T = StaffMember>(id: string) => {
  return request<T>(`/admin/staff/${id}`);
};

export const createStaff = async <T = StaffMember>(data: Partial<StaffMember>) => {
  return request<T>(`/admin/staff`, { method: "POST", body: JSON.stringify(data) });
};

export const updateStaff = async <T = StaffMember>(id: string, data: Partial<StaffMember>) => {
  return request<T>(`/admin/staff/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

export const deleteStaff = async (id: string) => {
  return request<{ data: { id: string } }>(`/admin/staff/${id}`, { method: "DELETE" });
};

// Community channels
export const getCommunityChannels = async (params?: { page?: number; limit?: number; q?: string; status?: string; category?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ChannelRecord>(`/admin/community/channels${queryString}`);
};

export const getCommunityChannelById = async <T = ChannelRecord>(id: string) => {
  return request<T>(`/admin/community/channels/${id}`);
};

export const createCommunityChannel = async <T = ChannelRecord>(data: Partial<ChannelRecord>) => {
  return request<T>(`/admin/community/channels`, { method: "POST", body: JSON.stringify(data) });
};

export const updateCommunityChannel = async <T = ChannelRecord>(id: string, data: Partial<ChannelRecord>) => {
  return request<T>(`/admin/community/channels/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

export const deleteCommunityChannel = async (id: string) => {
  return request<{ data: { id: string } }>(`/admin/community/channels/${id}`, { method: "DELETE" });
};

// Community Posts
export const getCommunityChannelPosts = async (channelId: string, params?: { page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ChannelPost>(`/admin/community/channels/${channelId}/posts${queryString}`);
};

// Verification Companies
export const getVerificationCompanies = async (params?: { page?: number; limit?: number; q?: string; overallStatus?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.overallStatus) query.set("overallStatus", params.overallStatus);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<CompanyVerification>(`/admin/verification/companies${queryString}`);
};

export const getVerificationCompanyById = async <T = CompanyVerification>(id: string) => {
  return request<T>(`/admin/verification/companies/${id}`);
};

export const updateVerificationCompany = async <T = CompanyVerification>(id: string, data: Partial<CompanyVerification>) => {
  return request<T>(`/admin/verification/companies/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

// Verification documents
export const getVerificationCompanyDocuments = async (companyId: string, params?: { page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<VerificationDoc>(`/admin/verification/companies/${companyId}/documents${queryString}`);
};

export const getVerificationDocuments = async (params?: { page?: number; limit?: number; status?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<VerificationDoc>(`/admin/verification/documents${queryString}`);
};

export const getVerificationDocumentById = async <T = VerificationDoc>(id: string) => {
  return request<T>(`/admin/verification/documents/${id}`);
};

export const updateVerificationDocument = async <T = VerificationDoc>(id: string, data: Partial<VerificationDoc>) => {
  return request<T>(`/admin/verification/documents/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};


export const deleteVerificationDocument = async (id: string) => {
  return request<{ data: { id: string } }>(`/admin/verification/documents/${id}`, { method: "DELETE" });
};

// Reports
export const getReports = async (params?: { page?: number; limit?: number; q?: string; status?: string; targetType?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.status) query.set("status", params.status);
  if (params?.targetType) query.set("targetType", params.targetType);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ReportRecord>(`/admin/reports${queryString}`);
};

export const getReportById = async (id: string) => {
  return request<ReportRecord>(`/admin/reports/${id}`);
};

export const updateReport = async (id: string, data: { status: string }) => {
  return request<ReportRecord>(`/admin/reports/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

// Event and grant edits
export const updateEvent = async (id: string, data: Partial<Pick<EventRecord, "title" | "location" | "dateTime" | "capacity" | "status">>) => {
  return request<EventRecord>(`/admin/events/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

export const updateGrant = async (id: string, data: Partial<Pick<GrantRecord, "title" | "sector" | "fundingPool" | "status">>) => {
  return request<GrantRecord>(`/admin/grants/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

// Grant applications
export const getGrantApplications = async (grantId: string, params?: { page?: number; limit?: number; status?: string }) => {
  const query = new URLSearchParams({ grantId });
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  const queryString = `?${query.toString()}`;
  return requestPage<GrantApplicationRecord>(`/admin/grant-applications${queryString}`);
};

export const updateGrantApplication = async (id: string, data: { status: string }) => {
  return request<GrantApplicationRecord>(`/admin/grant-applications/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

// Articles
export const createArticle = async (data: ArticleInput) => {
  return request<ArticleRecord>(`/admin/articles`, { method: "POST", body: JSON.stringify(data) });
};

export const updateArticle = async (id: string, data: Partial<ArticleInput>) => {
  return request<ArticleRecord>(`/admin/articles/${id}`, { method: "PATCH", body: JSON.stringify(data) });
};

/** Upload a banner image; store the returned `url` on the article. */
export const uploadArticleBanner = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=article-banner`, { method: "POST", body });
};

// Community moderation
export const deleteCommunityPost = async (id: string) => {
  return request<undefined>(`/admin/community/posts/${id}`, { method: "DELETE" });
};

// Staff
export const inviteStaff = async (data: { email: string; role?: string; roles?: string[]; name?: string }) => {
  return request<StaffMember>(`/admin/staff/invite`, { method: "POST", body: JSON.stringify(data) });
};

// Analytics
export const getAnalytics = async () => {
  return request<AnalyticsSummary>(`/admin/analytics`);
};

// Opportunity moderation
/** One page of postings, newest first; `meta` carries the real totals, so a caller can read every page. */
export const getOpportunityPage = async (params: { page: number; limit: number }) => {
  const queryString = `?${new URLSearchParams({ page: String(params.page), limit: String(params.limit) }).toString()}`;
  return requestPage<OpportunityRecord>(`/admin/opportunities${queryString}`);
};

export const getOpportunityById = async (id: string) => {
  return request<OpportunityRecord>(`/admin/opportunities/${id}`);
};

/** Why a posting is turned down (SEC-151): a reason code, and a note for the hirer ("other" needs one). */
export type PostingRejection = { reason: string; note?: string };

/**
 * Approving vets and publishes a posting. Rejecting sets the status with the reason the hirer is shown (SEC-151:
 * the API refuses a rejection without one, and tells the hirer in the app).
 */
export const moderateOpportunity = async (id: string, decision: "approve" | "reject", rejection?: PostingRejection) => {
  const body =
    decision === "approve"
      ? { vetted: true, moderationStatus: "published" }
      : { moderationStatus: "rejected", rejectionReason: rejection?.reason, ...(rejection?.note ? { rejectionNote: rejection.note } : {}) };
  return request<OpportunityRecord>(`/admin/opportunities/${id}`, { method: "PATCH", body: JSON.stringify(body) });
};

export interface OpportunityCountsRecord {
  unvettedDrafts: number;
  drafts: number;
  published: number;
  pending: number;
  vetted: number;
  total: number;
}

export const getOpportunityCountsApi = async () => {
  return request<OpportunityCountsRecord>("/admin/opportunities/counts");
};

export const createOpportunityApi = async (data: Partial<OpportunityRecord>) => {
  return request<OpportunityRecord>("/admin/opportunities", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateOpportunityApi = async (id: string, data: Partial<OpportunityRecord>) => {
  return request<OpportunityRecord>(`/admin/opportunities/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

/** GOD-T103: what the bulk delete did: the ids it deleted, and each one it could not delete with the reason. */
export type BulkDeleteResult = { deleted: string[]; failed: { id: string; title?: string; reason: string }[] };

/** GOD-T103: deletes the opportunities ticked in the queue (at most 100), each from the website first. */
export const bulkDeleteOpportunitiesApi = async (ids: string[]) => {
  return request<BulkDeleteResult>("/admin/opportunities/bulk-delete", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
};

export const unpublishOpportunityApi = async (id: string) => {
  return request<OpportunityRecord>(`/admin/opportunities/${id}/unpublish`, {
    method: "POST",
  });
};

export const getOpportunityMetricsApi = async (id: string) => {
  return request<{ listingId: string; views: { website: number; app: number }; applications: { website: number; app: number } }>(`/admin/opportunities/${id}/metrics`);
};

// BE-012: Website Audience API
export interface WebsiteChannelRecord {
  channel: string;
  views: number;
}

export interface WebsiteMonthRecord {
  id?: string;
  month: string;
  views: number;
  dailyFirstVisits: number;
  dailyVisitors: number;
  channels: WebsiteChannelRecord[];
  /** App views, or null when app analytics are not tracked for the month (the report shows "No data"). */
  appViews?: number | null;
  source?: "manual" | "ga4";
  updatedBy?: string;
  updatedByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const getWebsiteAudienceApi = async (months: number = 6, order: "asc" | "desc" = "asc") => {
  return request<WebsiteMonthRecord[]>(`/admin/website-audience?months=${months}&order=${order}`);
};

export const getWebsiteMonthApi = async (month: string) => {
  return request<WebsiteMonthRecord>(`/admin/website-audience/${month}`);
};

export const updateWebsiteMonthApi = async (month: string, data: Partial<WebsiteMonthRecord>) => {
  return request<WebsiteMonthRecord>(`/admin/website-audience/${month}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const syncWebsiteAudienceApi = async (month?: string) => {
  return request<{ status: string; message?: string; month?: string; record?: WebsiteMonthRecord }>(`/admin/website-audience/sync`, {
    method: "POST",
    body: JSON.stringify(month ? { month } : {}),
  });
};

export interface RolesPermissionsPayload {
  roleIds: string[];
  screens: string[];
  toggles: Record<string, Record<string, boolean>>;
  matrix: Record<string, Record<string, "view" | "edit">>;
}

export const getRolesPermissions = async () => {
  return request<RolesPermissionsPayload>("/admin/roles-permissions");
};

export const updateRolesPermissions = async (toggles: Record<string, Record<string, boolean>>) => {
  return request<{ toggles: Record<string, Record<string, boolean>> }>("/admin/roles-permissions", {
    method: "PUT",
    body: JSON.stringify({ toggles }),
  });
};

// BE-002: Targets API
export interface TargetApiItem {
  kpi: string;
  value: number;
  effectiveFrom: string;
  seq: number;
  metric: string;
  target: number;
}

export interface TargetHistoryApiItem {
  id: string;
  kpi: string;
  value: number;
  effectiveFrom: string;
  previous: number | null;
  changedBy?: string;
  changedByName?: string;
  changedAt: string;
  seq: number;
  replaced: boolean;
}

export const getTargets = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<TargetApiItem[]>(`/admin/targets${query}`);
};

export const getTargetHistory = async () => {
  return request<TargetHistoryApiItem[]>("/admin/targets/history");
};

export const saveTargetsApi = async (effectiveFrom: string, targets: { kpi: string; value: number }[]) => {
  return request<{ saved: number; effectiveFrom: string; targets: TargetApiItem[] }>("/admin/targets", {
    method: "POST",
    body: JSON.stringify({ effectiveFrom, targets }),
  });
};

// BE-003: Thresholds & Change History API
export interface ThresholdApiItem {
  green: number;
  amber: number;
  greenRatio: number;
  amberRatio: number;
  effectiveFrom: string;
  seq: number;
}

export interface ThresholdHistoryApiItem {
  id: string;
  green: number;
  amber: number;
  effectiveFrom: string;
  previous: { green: number; amber: number } | null;
  changedBy?: string;
  changedByName?: string;
  changedAt: string;
  seq: number;
  replaced: boolean;
}

export type ChangeHistoryItem =
  | (TargetHistoryApiItem & { type: "target" })
  | (ThresholdHistoryApiItem & { type: "threshold" });

export const getThresholds = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<ThresholdApiItem>(`/admin/thresholds${query}`);
};

export const getThresholdHistory = async () => {
  return request<ThresholdHistoryApiItem[]>("/admin/thresholds/history");
};

export const saveThresholdsApi = async (green: number, amber: number, effectiveFrom: string) => {
  return request<ThresholdApiItem>("/admin/thresholds", {
    method: "POST",
    body: JSON.stringify({ green, amber, effectiveFrom }),
  });
};

export const getCombinedChangeHistory = async () => {
  return request<ChangeHistoryItem[]>("/admin/change-history");
};

// BE-005: Programs API
export interface ProgramApiRecord {
  id: string;
  title: string;
  name: string;
  programType: string;
  type: string;
  status: "planned" | "running" | "delivered" | "cancelled";
  format?: string;
  country?: string;
  location?: string;
  participantCount: number;
  participants: number;
  participantTarget: number;
  target: number;
  facilitators?: string[];
  notes?: string;
  startAt?: string;
  endAt?: string;
  deliveredAt?: string;
  partnerId?: string;
  partnerName?: string;
  warning?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const getPrograms = async (params?: { page?: number; limit?: number; status?: string; programType?: string; country?: string; q?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.programType) query.set("programType", params.programType);
  if (params?.country) query.set("country", params.country);
  if (params?.q) query.set("q", params.q);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ProgramApiRecord>(`/admin/programs${queryString}`);
};

export const getUpcomingPrograms = async () => {
  return request<ProgramApiRecord[]>("/admin/programs/upcoming");
};

export const getProgramById = async (id: string) => {
  return request<ProgramApiRecord>(`/admin/programs/${id}`);
};

/** What the program form sends. `partnerId: null` removes the link; dates are ISO date-times. */
export type ProgramWriteInput = Omit<Partial<ProgramApiRecord>, "id" | "partnerId" | "partnerName" | "warning" | "createdAt" | "updatedAt"> & {
  partnerId?: string | null;
};

export const createProgramApi = async (data: ProgramWriteInput) => {
  return request<ProgramApiRecord>("/admin/programs", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateProgramApi = async (id: string, data: ProgramWriteInput) => {
  return request<ProgramApiRecord>(`/admin/programs/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const deleteProgramApi = async (id: string) => {
  return request<{ id: string }>(`/admin/programs/${id}`, {
    method: "DELETE",
  });
};

// BE-006: Partners & Pipeline API
export interface PartnerStageEntryApi {
  stage: string;
  at: string;
  from?: string;
  by?: string;
  byName?: string;
}

export interface PartnerApiRecord {
  id: string;
  name: string;
  organizationName: string;
  type: string;
  partnerType: string;
  country?: string;
  sector?: string;
  ownerId?: string;
  assignedOwnerId?: string;
  ownerName?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  provides?: string;
  sourcedVia?: string;
  sourcedBy?: string;
  notes?: string;
  stage: string;
  stageHistory: PartnerStageEntryApi[];
  closed: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MovePartnerApiResult {
  partner: PartnerApiRecord;
  from: string;
  to: string;
  closedChange: "closed" | "reopened" | null;
}

export interface PipelineHealthApiRecord {
  openDeals: number;
  needed: number | null;
  ratio: number | null;
  status: "healthy" | "thin" | "critical" | "unknown";
  closeRate: number | null;
  closedInWindow: number;
  reachedOutreachInWindow: number;
  target?: number;
  month?: string;
}

export interface PipelineStageLabelsApi {
  prospect: string;
  outreach: string;
  proposal: string;
  mou: string;
  onboard: string;
  renew: string;
}

export const getPartners = async (params?: { page?: number; limit?: number; stage?: string; country?: string; partnerType?: string; closed?: boolean; q?: string }) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.stage) query.set("stage", params.stage);
  if (params?.country) query.set("country", params.country);
  if (params?.partnerType) query.set("partnerType", params.partnerType);
  if (params?.closed !== undefined) query.set("closed", String(params.closed));
  if (params?.q) query.set("q", params.q);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<PartnerApiRecord>(`/admin/partners${queryString}`);
};

/** SEC-135: a partner's linked programs, sent with its page under the Partners grant: only what the page shows. */
export type LinkedProgramApiRecord = Pick<ProgramApiRecord, "id" | "title" | "programType" | "status" | "startAt" | "endAt" | "partnerId">;

/** A partner's page: the partner and its linked programs. */
export interface PartnerDetailApiRecord extends PartnerApiRecord {
  programs?: LinkedProgramApiRecord[];
}

export const getPartnerById = async (id: string) => {
  return request<PartnerDetailApiRecord>(`/admin/partners/${id}`);
};

/** SEC-135: who can own a partner (active staff, by user id), under the Partners edit grant. */
export const getPartnerOwnerOptionsApi = async () => request<{ id: string; name: string; roles: string[] }[]>("/admin/partners/owner-options");

/** SEC-135: the program form's partner choices, under the Programs edit grant. */
export const getProgramPartnerOptionsApi = async () => request<{ id: string; name: string }[]>("/admin/programs/partner-options");

/** What the partner form sends. The stage and its history change only through movePartnerApi. */
export type PartnerWriteInput = Omit<
  Partial<PartnerApiRecord>,
  "id" | "stage" | "stageHistory" | "closed" | "ownerName" | "ownerId" | "assignedOwnerId" | "createdAt" | "updatedAt"
> & {
  assignedOwnerId?: string | null;
};

export const createPartnerApi = async (data: PartnerWriteInput) => {
  return request<PartnerApiRecord>("/admin/partners", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updatePartnerApi = async (id: string, data: PartnerWriteInput) => {
  return request<PartnerApiRecord>(`/admin/partners/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const movePartnerApi = async (id: string, to: string) => {
  return request<MovePartnerApiResult>(`/admin/partners/${id}/move`, {
    method: "POST",
    body: JSON.stringify({ to }),
  });
};

export const deletePartnerApi = async (id: string) => {
  return request<{ id: string }>(`/admin/partners/${id}`, {
    method: "DELETE",
  });
};

export const getPipelineHealthApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<PipelineHealthApiRecord>(`/admin/partners/pipeline-health${query}`);
};

export const getPipelineStagesApi = async () => {
  return request<PipelineStageLabelsApi>("/admin/settings/pipeline-stages");
};

export const updatePipelineStagesApi = async (stages?: Partial<PipelineStageLabelsApi>, reset?: boolean) => {
  const body = reset ? { reset: true } : { ...stages };
  return request<PipelineStageLabelsApi>("/admin/settings/pipeline-stages", {
    method: "PUT",
    body: JSON.stringify(body),
  });
};

export interface AmbassadorApiRecord {
  id: string;
  name: string;
  fullName?: string;
  email: string;
  phone?: string;
  country: string;
  city: string;
  campus: string;
  memberType: "student" | "graduate" | "staff" | "volunteer";
  description?: string;
  roleTitle?: string;
  profilePhoto?: string;
  photoUrl?: string;
  tier: "ambassador" | "senior" | "lead";
  status: "applicant" | "onboarding" | "active" | "dormant";
  assignedLeadId?: string;
  leadName?: string;
  trained: boolean;
  linkedUserId?: string;
  linkedSeekerId?: string;
  referralCode: string;
  joinedAt: string;
  dormantSince?: string;
  /** BE-029 import fields. */
  whatsapp?: string;
  region?: string;
  pictureSourceUrl?: string;
  submittedAt?: string;
  /** The copy of pictureSourceUrl into our storage (absent when there is nothing to copy). */
  pictureImport?: { status: "pending" | "processing" | "done" | "failed"; attempts?: number; lastError?: string };
}

export interface AmplificationLogApiRecord {
  id: string;
  ambassadorId: string;
  channel: string;
  at: string;
  clicks: number;
  applications?: number;
  listingId?: string;
  note?: string;
}

export interface NetworkSummaryApiRecord {
  size: number;
  active: number;
  sharedActive: number;
  activityRate: number | null;
  month: string;
}

export interface LeaderboardRowApiRecord {
  rank: number;
  shares: number;
  clicks: number;
  signups: number;
  ambassador: AmbassadorApiRecord;
  sharesLogged?: number;
  distinctReferredClicks?: number;
  verifiedSignups?: number;
  name?: string;
  country?: string;
  campus?: string;
  tier?: string;
}

export const getAmbassadors = async (params?: {
  status?: string;
  tier?: string;
  country?: string;
  q?: string;
  page?: number;
  limit?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.tier) query.set("tier", params.tier);
  if (params?.country) query.set("country", params.country);
  if (params?.q) query.set("q", params.q);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<AmbassadorApiRecord>(`/admin/ambassadors${queryString}`);
};

export const getAmbassadorById = async (id: string) => {
  return request<AmbassadorApiRecord>(`/admin/ambassadors/${id}`);
};

export const getAmbassadorDetailApi = async (id: string, month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<{
    ambassador: AmbassadorApiRecord;
    leadName?: string;
    /** The user account the ambassador also has, or null. */
    linkedAccount?: { id: string; name: string; email: string } | null;
    logs: AmplificationLogApiRecord[];
    stats: { shares: number; clicks: number; signups: number };
  }>(`/admin/ambassadors/${id}/detail${query}`);
};

/** What the admin form sends. `null` clears an optional link (lead, linked account); the server sets code and dates. */
export type AmbassadorWriteInput = Omit<
  Partial<AmbassadorApiRecord>,
  "id" | "referralCode" | "joinedAt" | "dormantSince" | "assignedLeadId" | "linkedUserId" | "linkedSeekerId" | "leadName" | "pictureImport" | "submittedAt"
> & {
  assignedLeadId?: string | null;
  linkedUserId?: string | null;
};

export const createAmbassadorApi = async (data: AmbassadorWriteInput) => {
  return request<AmbassadorApiRecord>("/admin/ambassadors", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateAmbassadorApi = async (id: string, data: AmbassadorWriteInput) => {
  return request<AmbassadorApiRecord>(`/admin/ambassadors/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const deleteAmbassadorApi = async (id: string) => {
  return request<{ id: string }>(`/admin/ambassadors/${id}`, {
    method: "DELETE",
  });
};

export const logAmplificationApi = async (
  ambassadorId: string,
  data: { channel: string; note?: string; clicks?: number; at?: string }
) => {
  return request<AmplificationLogApiRecord>(`/admin/ambassadors/${ambassadorId}/amplifications`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const getAmbassadorAmplificationsApi = async (ambassadorId: string) => {
  return requestPage<AmplificationLogApiRecord>(`/admin/ambassadors/${ambassadorId}/amplifications`);
};

export const getNetworkSummaryApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<NetworkSummaryApiRecord>(`/admin/network/summary${query}`);
};

export const getLeaderboardApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<LeaderboardRowApiRecord[]>(`/admin/leaderboard${query}`);
};

/** Upload a listing's logo or featured image; store the returned `url` on the listing (the API refuses the picture itself). */
export const uploadListingImage = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=listing-image`, { method: "POST", body });
};

/** Upload an ambassador's profile photo; store the returned `url` as the ambassador's photo. */
export const uploadAmbassadorPhoto = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=ambassador-photo`, { method: "POST", body });
};

// --- Ambassador CSV import / export (BE-029) -----------------------------------------------------

/** One failed row as the server judged it (the server re-checks every row of the file). */
export interface AmbassadorImportErrorRow {
  row: number;
  email: string;
  reason: string;
}

export interface AmbassadorImportApiResult {
  choice: "skip" | "update";
  status: "active" | "pending";
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  merged: number;
  /** Google Drive pictures queued for copying into our storage. */
  picturesQueued: number;
  counts: { total: number; valid: number; warnings: number; errors: number; merged: number; exists: number };
  errors: AmbassadorImportErrorRow[];
  ignoredColumns: string[];
}

/** Sends the CSV file itself: the server parses and validates it again and writes the audit entry. */
export const importAmbassadorsApi = async (file: File, choice: "skip" | "update", status: "active" | "pending") => {
  const body = new FormData();
  body.append("choice", choice);
  body.append("status", status);
  body.append("file", file);
  return request<AmbassadorImportApiResult>("/admin/ambassadors/import", { method: "POST", body });
};

export interface AmbassadorExportRequest {
  scope: "all" | "filtered" | "selected";
  columns: string[];
  /** True only when a sensitive column (email, phone, WhatsApp) was ticked: the server drops them otherwise. */
  includeSensitive: boolean;
  ids?: string[];
  filters?: { status?: string; tier?: string; country?: string; search?: string };
}

/** The export file's text (UTF-8 with a byte-order mark). The server writes the audit entry. */
export const exportAmbassadorsApi = async (body: AmbassadorExportRequest) =>
  requestText("/admin/ambassadors/export", { method: "POST", body: JSON.stringify(body) });

export interface AmbassadorHistoryApiEntry {
  id: string;
  at: string;
  action: "ambassadors.import" | "ambassadors.export";
  outcome: "success" | "failure";
  actorName: string | null;
  metadata: Record<string, unknown>;
}

/** The latest imports and exports, newest first. */
export const getAmbassadorHistoryApi = async () => request<AmbassadorHistoryApiEntry[]>("/admin/ambassadors/history");

export type BeneficiarySource = "organic" | "ambassador" | "event" | "partner" | "import";

export interface BeneficiaryApiRecord {
  id: string;
  name: string;
  fullName?: string;
  email: string;
  phone?: string;
  country: string;
  institution: string;
  source: BeneficiarySource;
  sourceType?: string;
  verified: boolean;
  createdAt: string;
  addedById?: string;
  addedBy?: string;
  addedByName?: string;
  verifiedAt?: string;
  ambassadorId?: string;
  ambassadorName?: string;
  listingId?: string;
  opportunityId?: string;
  listingTitle?: string;
  /** GOD-T3: "app" (the person registered in the app) or "manual" (added by staff). */
  origin?: "app" | "manual";
  /** The app account an "app" record belongs to. */
  userId?: string;
}

export interface BeneficiaryPaceApiRecord {
  month: string;
  verified: number;
  target: number;
  pace: number;
  paceRounded: number;
  status: "on_pace" | "behind" | "far_behind";
  text: string;
  hint: string;
  gauge: {
    max: number;
    zones: { key: "on_pace" | "behind" | "far_behind"; percent: number }[];
    markerAt: number;
    paceAt: number;
    capped: string | null;
  };
}

export interface BeneficiarySourceCountApiRecord {
  source: BeneficiarySource;
  label: string;
  count: number;
}

export const getBeneficiaries = async (params?: {
  page?: number;
  limit?: number;
  source?: string;
  verified?: boolean;
  month?: string;
  q?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.source) query.set("source", params.source);
  if (params?.verified !== undefined) query.set("verified", String(params.verified));
  if (params?.month) query.set("month", params.month);
  if (params?.q) query.set("q", params.q);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<BeneficiaryApiRecord>(`/admin/beneficiaries${queryString}`);
};

export const getBeneficiaryById = async (id: string) => {
  return request<BeneficiaryApiRecord>(`/admin/beneficiaries/${id}`);
};

export const createBeneficiaryApi = async (data: Partial<BeneficiaryApiRecord>) => {
  return request<BeneficiaryApiRecord>("/admin/beneficiaries", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateBeneficiaryApi = async (id: string, data: Partial<BeneficiaryApiRecord>) => {
  return request<BeneficiaryApiRecord>(`/admin/beneficiaries/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const deleteBeneficiaryApi = async (id: string) => {
  return request<{ id: string }>(`/admin/beneficiaries/${id}`, {
    method: "DELETE",
  });
};

export const verifyBeneficiaryApi = async (id: string) => {
  return request<{ record: BeneficiaryApiRecord; undo: { id: string; verified: boolean; verifiedAt?: string } }>(
    `/admin/beneficiaries/${id}/verify`,
    { method: "POST" }
  );
};

export const undoVerifyBeneficiaryApi = async (id: string, data: { verified: boolean; verifiedAt?: string }) => {
  return request<{ record: BeneficiaryApiRecord }>(`/admin/beneficiaries/${id}/undo-verify`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const getBeneficiariesPaceApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<BeneficiaryPaceApiRecord>(`/admin/beneficiaries/pace${query}`);
};

export const getBeneficiariesSourcesApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<BeneficiarySourceCountApiRecord[]>(`/admin/beneficiaries/sources${query}`);
};

export const getBeneficiariesPendingCountApi = async () => {
  return request<{ count: number }>("/admin/beneficiaries/pending-count");
};

// BE-009: Social Posts API
export interface PlatformRowApiRecord {
  platform: string;
  label: string;
  posts: number;
  reach: number;
  engagement: number;
}

export interface SocialMonthlyTotalsApiRecord {
  month: string;
  posts: number;
  reach: number;
  engagement: number;
  targets: {
    posts: number;
    reach: number;
    engagement: number;
  };
  platforms: PlatformRowApiRecord[];
  leading: string | null;
  team: {
    posts: number;
    reach: number;
    engagement: number;
  };
}

export interface SocialPostApiRecord {
  id: string;
  platform: string;
  title: string;
  text?: string;
  url: string;
  reach: number;
  engagement: number;
  status: "draft" | "scheduled" | "published";
  postedAt: string;
  postedAtIso?: string;
  listingId?: string;
  listingTitle?: string;
  authorId?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SocialPostPayload {
  platform: string;
  title: string;
  text?: string;
  url: string;
  reach: number;
  engagement: number;
  status?: "draft" | "scheduled" | "published";
  postedAt: string;
  listingId?: string;
  opportunityId?: string;
}

export const getSocialPostsApi = async (params?: {
  month?: string;
  platform?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.month) query.set("month", params.month);
  if (params?.platform) query.set("platform", params.platform);
  if (params?.status) query.set("status", params.status);
  if (params?.search) query.set("search", params.search);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<SocialPostApiRecord>(`/admin/social-posts${queryString}`);
};

export const getSocialPostByIdApi = async (id: string) => {
  return request<SocialPostApiRecord>(`/admin/social-posts/${id}`);
};

export const createSocialPostApi = async (data: SocialPostPayload) => {
  return request<SocialPostApiRecord>("/admin/social-posts", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateSocialPostApi = async (id: string, data: Partial<SocialPostPayload>) => {
  return request<SocialPostApiRecord>(`/admin/social-posts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const deleteSocialPostApi = async (id: string) => {
  return request<{ id: string; deleted: boolean }>(`/admin/social-posts/${id}`, {
    method: "DELETE",
  });
};

export const getSocialMonthlyTotalsApi = async (month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<SocialMonthlyTotalsApiRecord>(`/admin/social-posts/monthly-totals${query}`);
};

// --- Testimonials ---------------------------------------------------------------------------------

export type TestimonialStatusApi = "pending" | "approved" | "unpublished" | "rejected";
export type TestimonialActionApi = "approve" | "reject" | "unpublish" | "reapprove";

export interface TestimonialApiRecord {
  id: string;
  name: string;
  author: string;
  email: string;
  role: string;
  comment: string;
  quote: string;
  photo: string | null;
  status: TestimonialStatusApi;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestimonialModeratePayload {
  action?: TestimonialActionApi;
  status?: TestimonialStatusApi;
  rejectionReason?: string;
}

export interface TestimonialPayload {
  name?: string;
  author?: string;
  email?: string;
  comment?: string;
  quote?: string;
  role?: string;
  photo?: string;
  status?: TestimonialStatusApi;
  submittedAt?: string;
}

export const getTestimonialsApi = async (params?: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.search) query.set("search", params.search);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<TestimonialApiRecord>(`/admin/testimonials${queryString}`);
};

export const getTestimonialByIdApi = async (id: string) => {
  return request<TestimonialApiRecord>(`/admin/testimonials/${id}`);
};

export const getTestimonialPendingCountApi = async () => {
  return request<{ count: number }>("/admin/testimonials/pending-count");
};

export const moderateTestimonialApi = async (id: string, data: TestimonialModeratePayload) => {
  return request<TestimonialApiRecord>(`/admin/testimonials/${id}/moderate`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const createTestimonialApi = async (data: TestimonialPayload) => {
  return request<TestimonialApiRecord>("/admin/testimonials", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const updateTestimonialApi = async (id: string, data: Partial<TestimonialPayload>) => {
  return request<TestimonialApiRecord>(`/admin/testimonials/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

export const deleteTestimonialApi = async (id: string) => {
  return request<{ id: string; deleted: boolean }>(`/admin/testimonials/${id}`, {
    method: "DELETE",
  });
};



// There is deliberately no admin self-service signup. Public registration
// cannot mint the 'admin' role, so admins are provisioned server-side with
// `npm run user:create-admin -- --email ... --name ...` in kredibble-backend.

// --- Ambassador applications ---------------------------------------------------------------------

export type AmbassadorRequestStatus = "pending" | "approved" | "rejected";

export type AmbassadorRequestRecord = {
  id: string;
  userId: string;
  role: "seeker" | "hirer";
  name: string;
  email: string;
  phone?: string;
  country?: string;
  city?: string;
  profession?: string;
  organisation?: string;
  motivation?: string;
  status: AmbassadorRequestStatus;
  reviewNote?: string;
  reviewedAt?: string;
  channelId?: string;
  createdAt: string;
  updatedAt: string;
  /** Only on the single-record read. */
  user?: { id: string; name: string; email: string; role: string; emailVerified: boolean; joinedAt: string; avatarUrl?: string };
  verified?: boolean;
  profile?: AmbassadorApplicantProfile | null;
};

/** The applicant's own profile details, as they appear on their Manage profile page in the app. */
export type AmbassadorApplicantProfile =
  | {
      kind: "seeker";
      profession?: string; university?: string; country?: string; city?: string; phone?: string;
      bio?: string; professionalSummary?: string; experienceLevel?: string;
      technicalSkills: string[]; softSkills: string[]; tools: string[]; certifications: string[];
      rating: number; verified: boolean; applicationsCount: number;
    }
  | {
      kind: "hirer";
      companyName?: string; tagline?: string; industry?: string; companySize?: string; location?: string; website?: string;
      companyEmail?: string; description?: string; recruiterName?: string; recruiterRole?: string; recruiterEmail?: string;
      recruiterPhone?: string; recruiterLinkedin?: string; verified: boolean; verification?: string; postingsCount: number;
    };

export const getAmbassadorRequests = async (params?: { status?: AmbassadorRequestStatus; role?: string; q?: string; page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.role) query.set("role", params.role);
  if (params?.q) query.set("q", params.q);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<AmbassadorRequestRecord>(`/admin/ambassador-requests${queryString}`);
};

export const getAmbassadorRequestById = async (id: string) => request<AmbassadorRequestRecord>(`/admin/ambassador-requests/${id}`);

export const approveAmbassadorRequest = async (id: string, data: { channelId?: string; note?: string }) =>
  request<AmbassadorRequestRecord>(`/admin/ambassador-requests/${id}/approve`, { method: "POST", body: JSON.stringify(data) });

export const revokeAmbassador = async (id: string, note?: string) =>
  request<AmbassadorRequestRecord & { removedFrom?: string[] }>(`/admin/ambassador-requests/${id}/revoke`, { method: "POST", body: JSON.stringify({ note }) });

export const rejectAmbassadorRequest = async (id: string, note?: string) =>
  request<AmbassadorRequestRecord>(`/admin/ambassador-requests/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) });

// --- Expert listing ------------------------------------------------------------------------------
// Seekers apply in the app to be shown on the Expert listing; an admin approves, turns down or hides them here.

export type ExpertStatus = "pending" | "approved" | "rejected" | "hidden";

/** What the public profile will show for this expert, exactly as the app builds it. */
export type ExpertPreview = {
  name: string;
  profession: string;
  location: string;
  university?: string;
  experienceLevel?: string;
  bio: string;
  professionalSummary: string;
  technicalSkills: string[];
  softSkills: string[];
  tools: string[];
  certifications: string[];
  education: { degree?: string; institution?: string; duration?: string }[];
  workExperience: { role?: string; company?: string; location?: string; duration?: string; bullets?: string[] }[];
  projects: { name?: string; bullets?: string[] }[];
  contact: { email?: string; phone?: string; website?: string };
};

export type ExpertApplicationRecord = {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  profession?: string;
  country?: string;
  city?: string;
  experienceLevel?: string;
  verified: boolean;
  status: ExpertStatus;
  appliedAt?: string;
  reviewedAt?: string;
  reviewNote?: string;
  rating: number;
  ratingCount: number;
  /** Only on the single-record read. */
  emailVerified?: boolean;
  joinedAt?: string;
  missing?: string[];
  preview?: ExpertPreview;
  contactShown?: { email: boolean; phone: boolean; website: boolean };
};

export const getAdminExperts = async (params?: { status?: ExpertStatus; q?: string; page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.q) query.set("q", params.q);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<ExpertApplicationRecord>(`/admin/experts${queryString}`);
};

export const getAdminExpertById = async (id: string) => request<ExpertApplicationRecord>(`/admin/experts/${id}`);

const decideBody = (note?: string) => JSON.stringify(note ? { note } : {});

export const approveExpert = async (id: string, note?: string) =>
  request<ExpertApplicationRecord>(`/admin/experts/${id}/approve`, { method: "POST", body: decideBody(note) });
export const rejectExpert = async (id: string, note: string) =>
  request<ExpertApplicationRecord>(`/admin/experts/${id}/reject`, { method: "POST", body: decideBody(note) });
export const hideExpert = async (id: string, note: string) =>
  request<ExpertApplicationRecord>(`/admin/experts/${id}/hide`, { method: "POST", body: decideBody(note) });
export const unhideExpert = async (id: string) =>
  request<ExpertApplicationRecord>(`/admin/experts/${id}/unhide`, { method: "POST", body: decideBody() });

// --- Admin-managed channels: create, members and group chat -------------------------------------------

export type ChannelMemberRecord = {
  id: string;
  userId: string;
  name?: string;
  email?: string;
  userRole?: string;
  role: "member" | "admin";
  status: string;
  joinedAt: string;
};

export type ChatMessageRecord = {
  id: string;
  channelId: string;
  /** null for an announcement; otherwise the announcement this message replies to. */
  parentId: string | null;
  allowReplies: boolean;
  replyCount: number;
  senderId: string;
  senderName: string;
  senderRole: "seeker" | "hirer" | "admin";
  body: string;
  createdAt: string;
};

/** Upload the picture of a channel being created; pass the returned `url` as the channel's `avatar`. */
export const uploadChannelAvatar = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=channel-avatar`, { method: "POST", body });
};

export const createAdminChannel = async (data: { name: string; bio?: string; avatar?: string; visibility: "public" | "private"; segments?: ("general" | "ambassador")[] }) =>
  request<ChannelRecord>(`/admin/channels`, { method: "POST", body: JSON.stringify(data) });

// BE-023: move a user between stakeholder segments (audited).
export const moveUserSegmentApi = async (id: string, data: { segment: "general" | "ambassador"; reason?: string }) =>
  request<{ id: string; previous: string; segment: "general" | "ambassador"; changed: boolean }>(`/admin/users/${id}/segment`, { method: "PATCH", body: JSON.stringify(data) });

export const getChannelMembers = async (channelId: string) => request<ChannelMemberRecord[]>(`/admin/channels/${channelId}/members`);

export const addChannelMember = async (channelId: string, userId: string) =>
  request<unknown>(`/admin/channels/${channelId}/members`, { method: "POST", body: JSON.stringify({ userId }) });

export const removeChannelMember = async (channelId: string, userId: string) =>
  request<unknown>(`/admin/channels/${channelId}/members/${userId}`, { method: "DELETE" });

export const getChannelMessages = async (channelId: string, params?: { before?: string; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.before) query.set("before", params.before);
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request<ChatMessageRecord[]>(`/admin/channels/${channelId}/messages${queryString}`);
};

export const sendChannelMessage = async (channelId: string, body: string, options: { allowReplies?: boolean; parentId?: string } = {}) =>
  request<ChatMessageRecord>(`/admin/channels/${channelId}/messages`, { method: "POST", body: JSON.stringify({ body, ...options }) });

/** Turns replies on or off for a post that is already published. */
export const setPostAllowReplies = async (channelId: string, messageId: string, allowReplies: boolean) =>
  request<ChatMessageRecord>(`/admin/channels/${channelId}/messages/${messageId}`, { method: "PATCH", body: JSON.stringify({ allowReplies }) });

export const getChannelThread = async (channelId: string, messageId: string) =>
  request<{ post: ChatMessageRecord; replies: ChatMessageRecord[] }>(`/admin/channels/${channelId}/messages/${messageId}/replies`);

// BE-013: Monthly Reports
export interface MonthlyReportRecord {
  id: string;
  reportMonth: string;
  view: "partner" | "team";
  generatedAt: string;
  generatedBy?: string;
  generatedByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PartnerReportMetricRecord {
  id: string;
  label: string;
  value: number;
  previous: number | null;
  delta: {
    kind: "up" | "down" | "flat" | "na" | "none";
    text: string;
    percent: number | null;
  };
  description: string;
}

export interface PartnerReportResponse {
  month: string;
  audience: "partner";
  metrics: PartnerReportMetricRecord[];
  trend?: { month: string; value: number }[];
  audienceTrend?: { month: string; value: number }[];
  channels?: { channel: string; platform: string; posts: number; reach: number; engagement: number }[];
  kpis: unknown[];
  pipeline: unknown;
  databasePace: unknown;
  recordsBySource: { sourceType: string; count: number }[];
  ambassadorNetwork: { size: number; activityRate: number };
  social: { reach: number; engagement: number };
  websiteAudience: unknown;
  monthOverMonthGrowth: {
    opportunitiesPublished: number | null;
    beneficiariesAdded: number | null;
    socialReach: number | null;
    websiteViews: number | null;
  };
}

export interface TeamReportResponse {
  month: string;
  audience: "team";
  kpis: unknown[];
  pipeline: unknown;
  pipelineTarget: number;
  pace: unknown;
  databasePace: unknown;
  sources: { sourceType: string; count: number }[];
  recordsBySource: { sourceType: string; count: number }[];
  network: { size: number; active: number; activityRate: number };
  ambassadorNetwork: { size: number; activityRate: number };
  top: unknown[];
  topAmbassadors: unknown[];
  social: {
    reach: number;
    engagement: number;
    posts: number;
    platforms: { channel: string; platform: string; posts: number; reach: number; engagement: number }[];
  };
  people: unknown[];
  teamScorecards: unknown[];
  tooEarly: boolean;
  websiteAudience: unknown;
  monthOverMonthGrowth: {
    opportunitiesPublished: number | null;
    beneficiariesAdded: number | null;
    socialReach: number | null;
    websiteViews: number | null;
  };
}

export const recordMonthlyReportApi = async (data: { reportMonth: string; view: "partner" | "team"; generatedAt?: string }) =>
  request<MonthlyReportRecord>("/admin/monthly-reports", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const getMonthlyReportsApi = async (params?: { reportMonth?: string; month?: string; view?: "partner" | "team"; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.reportMonth) query.set("reportMonth", params.reportMonth);
  if (params?.month) query.set("month", params.month);
  if (params?.view) query.set("view", params.view);
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request<MonthlyReportRecord[]>(`/admin/monthly-reports${queryString}`);
};

// BE-026: inbound website-sync event log + retry (failures visible here).
export type SyncEventRecord = {
  id: string;
  eventId: string;
  resource: "opportunity" | "ambassador";
  externalId: string;
  status: "received" | "applied" | "failed";
  error?: string | null;
  source: "webhook" | "pull";
  appliedAt?: string | null;
  createdAt: string;
  retried?: boolean;
};

export const getSyncEventsApi = async (params?: { status?: "received" | "applied" | "failed"; resource?: "opportunity" | "ambassador"; page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.resource) query.set("resource", params.resource);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<SyncEventRecord>(`/admin/sync/events${queryString}`);
};

export const retrySyncEventApi = async (eventId: string) =>
  request<SyncEventRecord>(`/admin/sync/events/${encodeURIComponent(eventId)}/retry`, { method: "POST" });

export const getPartnerReportApi = async (month?: string) => {
  const queryString = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<PartnerReportResponse>(`/admin/reports/partner${queryString}`);
};

export const getTeamReportApi = async (month?: string) => {
  const queryString = month ? `?month=${encodeURIComponent(month)}` : "";
  return request<TeamReportResponse>(`/admin/reports/team${queryString}`);
};

// BE-014: Overview feed and attention types and API callers
export interface AttentionCountsResponse {
  pendingVerifications: number;
  openReports: number;
  pendingTestimonials: number;
  draftListings: number;
  unvettedDrafts?: number;
  pendingRecords: number;
  pendingAmbassadorRequests: number;
}

export interface OverviewFeedItem {
  key: string;
  kind: "ambassador" | "partner" | "listing" | "program" | "record" | "testimonial";
  title: string;
  description: string;
  at: string;
  time: string;
}

export const getOverviewAttentionApi = async (): Promise<AttentionCountsResponse> => {
  return request<AttentionCountsResponse>("/admin/overview/attention");
};

export const getOverviewActivityApi = async (limit?: number): Promise<OverviewFeedItem[]> => {
  const query = new URLSearchParams();
  if (typeof limit === "number") query.set("limit", String(limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request<OverviewFeedItem[]>(`/admin/overview/activity${queryString}`);
};

// BE-015: Scorecard types and API callers
export interface ScorecardResponseData {
  month: string;
  isPast: boolean;
  notConnected: boolean;
  tooEarly: boolean;
  people: ScorecardPerson[];
  series: CompositePoint[] | null;
  summary?: {
    scored: number;
    average: number | null;
    belowAmber: number;
  };
}

export const getMyScorecardApi = async (month?: string): Promise<ScorecardResponseData> => {
  const query = new URLSearchParams();
  if (month) query.set("month", month);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request<ScorecardResponseData>(`/admin/scorecards/me${queryString}`);
};

export const getTeamScorecardApi = async (month?: string): Promise<ScorecardResponseData> => {
  const query = new URLSearchParams();
  if (month) query.set("month", month);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request<ScorecardResponseData>(`/admin/scorecards/team${queryString}`);
};

// BE-016: Settings & Integrations API callers
export interface IntegrationStatusApi {
  saved: boolean;
  tail: string;
  identifier: string;
}

export interface IntegrationsSettingsResponse {
  wordpress: IntegrationStatusApi;
  analytics: IntegrationStatusApi;
  [key: string]: unknown;
}

export interface AccountProfileApi {
  id: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  notificationPreferences: {
    digest?: boolean;
    verifications?: boolean;
    reports?: boolean;
    testimonials?: boolean;
  };
}

export const getIntegrationsSettingsApi = async (): Promise<IntegrationsSettingsResponse> => {
  return request<IntegrationsSettingsResponse>("/admin/settings/integrations");
};

export const updateIntegrationApi = async (
  kind: string,
  data: { identifier?: string; secret?: string }
): Promise<IntegrationStatusApi> => {
  return request<IntegrationStatusApi>(`/admin/settings/integrations/${kind}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const testIntegrationApi = async (
  kind: string
): Promise<{ success: boolean; message: string; kind: string }> => {
  return request<{ success: boolean; message: string; kind: string }>(`/admin/settings/integrations/${kind}/test`, {
    method: "POST",
  });
};

export const getAccountProfileApi = async (): Promise<AccountProfileApi> => {
  return request<AccountProfileApi>("/admin/settings/account");
};

export const updateAccountProfileApi = async (data: {
  name?: string;
  notificationPreferences?: Record<string, boolean>;
}): Promise<AccountProfileApi> => {
  return request<AccountProfileApi>("/admin/settings/account", {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const changePasswordApi = async (data: {
  currentPassword?: string;
  current?: string;
  newPassword?: string;
  next?: string;
}): Promise<{ success: boolean; message: string }> => {
  return request<{ success: boolean; message: string }>("/admin/settings/password", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

// --- BE-017: Community Posts Moderation -------------------------------------

export const deleteCommunityChannelPost = async (channelId: string, postId: string) => {
  return request<{ data: { id: string; removed: boolean } }>(`/admin/community/channels/${channelId}/posts/${postId}`, {
    method: "DELETE",
  });
};

export const moderateCommunityPost = async (postId: string, data: { flagged: boolean }) => {
  return request<ChannelPost>(`/admin/community/posts/${postId}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
};

// --- BE-017: Notifications Broadcasts ---------------------------------------

export interface SentNotificationRecord {
  id: string;
  title: string;
  message: string;
  audience: "seekers" | "hirers" | "both" | "all";
  type?: string;
  priority?: string;
  status: "sent" | "scheduled" | "cancelled";
  scheduledFor?: string | null;
  sentAt: string;
  createdAt: string;
  /** Only on the answer to a send (GOD-T77): whether the server pushes to phones, and how many phones the push reaches. */
  push?: BroadcastPushReach;
}

/** How far a broadcast's phone push reaches: `enabled` is the server's push switch, `phones` the registered phones in its audience. */
export interface BroadcastPushReach {
  enabled: boolean;
  phones: number;
}

export const getAdminNotifications = async (params?: {
  page?: number;
  limit?: number;
  q?: string;
  audience?: string;
  status?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q) query.set("q", params.q);
  if (params?.audience) query.set("audience", params.audience);
  if (params?.status) query.set("status", params.status);
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<SentNotificationRecord>(`/admin/notifications${queryString}`);
};

export const sendAdminNotification = async (data: {
  title: string;
  message: string;
  audience: "seekers" | "hirers" | "both" | "all";
  scheduledFor?: string;
  type?: string;
  priority?: string;
}) => {
  return request<SentNotificationRecord>(`/admin/notifications`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const deleteAdminNotification = async (id: string) => {
  return request<{ data: { id: string; removed: boolean } }>(`/admin/notifications/${id}`, {
    method: "DELETE",
  });
};

// --- BE-017: Reference data Lists -------------------------------------------

/** GOD-T59: an entry someone typed at registration that waits for staff review. */
export interface ReferenceSuggestionApi {
  label: string;
  count: number;
  firstSuggestedAt: string;
  lastSuggestedAt: string;
}

export interface ReferenceListApi {
  key: string;
  label: string;
  singular: string;
  items: string[];
  updatedAt?: string | null;
  /** Only on GET /admin/reference-data: the list's review queue (GOD-T59). */
  pending?: ReferenceSuggestionApi[];
}

export interface ReferenceGroupApi {
  key: "seeker" | "hirer" | "grants";
  label: string;
  description: string;
  lists: ReferenceListApi[];
}

export const getAdminReferenceData = async (group?: string): Promise<ReferenceGroupApi[]> => {
  const query = group ? `?group=${encodeURIComponent(group)}` : "";
  return request<ReferenceGroupApi[]>(`/admin/reference-data${query}`);
};

export const getAdminReferenceList = async (
  group: string,
  key: string,
  params?: { q?: string; page?: number; limit?: number }
): Promise<{
  group: string;
  key: string;
  label: string;
  singular: string;
  items: string[];
  total: number;
}> => {
  const query = new URLSearchParams();
  if (params?.q) query.set("q", params.q);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return request(`/admin/reference-data/${group}/${key}${queryString}`);
};

export const updateAdminReferenceList = async (
  group: string,
  key: string,
  data: { items: string[]; label?: string; singular?: string }
): Promise<ReferenceListApi> => {
  return request<ReferenceListApi>(`/admin/reference-data/${group}/${key}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

/**
 * GOD-T59: approve (adds it to the list for everyone) or reject a suggestion from registration.
 * Resolves with the list's items after the decision.
 */
export const reviewAdminReferenceSuggestion = async (
  group: string,
  key: string,
  label: string,
  decision: "approve" | "reject",
): Promise<{ item: string; decision: "approve" | "reject"; added: boolean; items: string[] }> =>
  request(`/admin/reference-data/${encodeURIComponent(group)}/${encodeURIComponent(key)}/suggestions`, {
    method: "POST",
    body: JSON.stringify({ label, decision }),
  });

// BE-021: website category taxonomy + live tally.
export type CategoryMapRecord = {
  id: string;
  websiteCategory: string;
  appCategory: string | null;
  note?: string;
  updatedAt: string;
};

export type TallyReport = {
  websiteOpportunities: number;
  appOpportunities: number;
  report: {
    opportunities: { inBoth: unknown[]; onlyWebsite: unknown[]; onlyApp: unknown[] };
    categories: {
      inBoth: unknown[];
      onlyWebsite: unknown[];
      onlyApp: unknown[];
      differing: unknown[];
      unmapped: unknown[];
    };
  };
};

export const getCategoryTaxonomyApi = async (): Promise<CategoryMapRecord[]> => {
  return request<CategoryMapRecord[]>(`/admin/sync/taxonomy`);
};

export const updateCategoryMappingApi = async (data: { websiteCategory: string; appCategory?: string | null; note?: string }): Promise<CategoryMapRecord> => {
  return request<CategoryMapRecord>(`/admin/sync/taxonomy`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const getWebsiteTallyApi = async (): Promise<TallyReport> => {
  return request<TallyReport>(`/admin/sync/tally`);
};

/** GOD-T85: what copying the website's listings into the app would do now (nothing is written). */
export type WebsiteCopyPlan = {
  website: number;
  inApp: number;
  toCopy: { wordpressId: string; title: string; websiteCategory: string; appType: string }[];
  skipped: { wordpressId: string; title: string; reason: string }[];
};

/** GOD-T85: one batch of the copy: what was copied (with notes for staff), what failed and why, and how many remain. */
export type WebsiteCopyBatch = {
  copied: { id: string; wordpressId: string; title: string; notes: string[] }[];
  failed: { wordpressId: string; title: string; reason: string }[];
  remaining: number;
  skipped: number;
};

export const getWebsiteCopyPlanApi = async (): Promise<WebsiteCopyPlan> => {
  return request<WebsiteCopyPlan>(`/admin/sync/website-copy`);
};

/** Copies the next batch of website listings into the app; `exclude` leaves out ones that failed earlier in this run. */
export const copyWebsiteListingsApi = async (body: { limit?: number; exclude?: string[] } = {}): Promise<WebsiteCopyBatch> => {
  return request<WebsiteCopyBatch>(`/admin/sync/website-copy`, { method: "POST", body: JSON.stringify(body) });
};

// BE-022: ingested news moderation (hide/show re-ingest-proof items). "kredibble" is an article the desk wrote itself.
export type NewsSource = "insight_ghana" | "african_journal" | "kredibble";
export type NewsItemRecord = {
  id: string;
  externalId: string;
  source: NewsSource;
  title: string;
  summary?: string;
  content?: string;
  link?: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
};

export const getAdminNewsApi = async (params?: { source?: NewsSource; hidden?: boolean; q?: string; page?: number; limit?: number }) => {
  const query = new URLSearchParams();
  if (params?.source) query.set("source", params.source);
  if (params?.hidden !== undefined) query.set("hidden", String(params.hidden));
  if (params?.q) query.set("q", params.q);
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  const queryString = query.toString() ? `?${query.toString()}` : "";
  return requestPage<NewsItemRecord>(`/admin/news${queryString}`);
};

export const moderateNewsItemApi = async (id: string, data: { hidden: boolean }) =>
  request<NewsItemRecord>(`/admin/news/${id}`, { method: "PATCH", body: JSON.stringify(data) });

/** An article the desk writes itself (it shows in the app's News feed as "Global Opportunity Desk"). */
export type NewsArticleInput = { title: string; summary: string; content: string; link: string; imageUrl: string; hidden: boolean };

export const getAdminNewsItemApi = async (id: string) => request<NewsItemRecord>(`/admin/news/${id}`);

/** Upload the picture of a News article; store the returned `url` on it. */
export const uploadNewsImage = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=news-image`, { method: "POST", body });
};

export const createNewsArticleApi = async (data: NewsArticleInput) =>
  request<NewsItemRecord>("/admin/news", { method: "POST", body: JSON.stringify(data) });

export const updateNewsArticleApi = async (id: string, data: Partial<NewsArticleInput>) =>
  request<NewsItemRecord>(`/admin/news/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const deleteNewsArticleApi = async (id: string) =>
  request<{ id: string; deleted: true }>(`/admin/news/${id}`, { method: "DELETE" });

// ---- BE-030: Showcase ("Meet our people") ----------------------------------------------------------------------------

/** Every category and entry, hidden ones included (GET /admin/showcase). */
export interface ShowcaseApiData {
  categories: ShowcaseCategory[];
  entries: ShowcaseEntry[];
}

/** What the entry form sends. The server trims the text; `photoUrl: null` removes the picture. */
export interface ShowcaseEntryWriteInput {
  categoryId: string;
  name: string;
  title: string;
  bio: string;
  country: string;
  providedBy: string;
  websiteUrl: string;
  photoUrl: string | null;
  visible: boolean;
  linkedAmbassadorId?: string;
  linkedPartnerId?: string;
}

export interface ShowcaseHistoryApiEntry {
  id: string;
  at: string;
  action: string;
  outcome: "success" | "failure";
  actorName: string | null;
  /** `summary` is the readable line; the rest are the facts behind it. */
  metadata: Record<string, unknown>;
}

export const getShowcaseApi = async () => request<ShowcaseApiData>("/admin/showcase");
export const getShowcaseHistoryApi = async () => request<ShowcaseHistoryApiEntry[]>("/admin/showcase/history");

export const createShowcaseEntryApi = async (body: ShowcaseEntryWriteInput) =>
  request<ShowcaseEntry>("/admin/showcase/entries", { method: "POST", body: JSON.stringify(body) });
export const updateShowcaseEntryApi = async (id: string, body: Partial<ShowcaseEntryWriteInput>) =>
  request<ShowcaseEntry>(`/admin/showcase/entries/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const setShowcaseEntryVisibleApi = async (id: string, visible: boolean) =>
  request<ShowcaseEntry>(`/admin/showcase/entries/${id}/visibility`, { method: "POST", body: JSON.stringify({ visible }) });
export const moveShowcaseEntryApi = async (id: string, direction: "up" | "down") =>
  request<{ from: number; to: number }>(`/admin/showcase/entries/${id}/move`, { method: "POST", body: JSON.stringify({ direction }) });
export const deleteShowcaseEntryApi = async (id: string) => request<undefined>(`/admin/showcase/entries/${id}`, { method: "DELETE" });

export const createShowcaseCategoryApi = async (body: { name: string; kind: ShowcaseKind }) =>
  request<ShowcaseCategory>("/admin/showcase/categories", { method: "POST", body: JSON.stringify(body) });
export const updateShowcaseCategoryApi = async (id: string, body: { name?: string; kind?: ShowcaseKind; visible?: boolean }) =>
  request<ShowcaseCategory>(`/admin/showcase/categories/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const moveShowcaseCategoryApi = async (id: string, direction: "up" | "down") =>
  request<{ from: number; to: number }>(`/admin/showcase/categories/${id}/move`, { method: "POST", body: JSON.stringify({ direction }) });
export const deleteShowcaseCategoryApi = async (id: string) => request<undefined>(`/admin/showcase/categories/${id}`, { method: "DELETE" });

/** Upload a Showcase picture; store the returned https `url` on the entry. */
export const uploadShowcasePhoto = async (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return request<UploadResult>(`/admin/upload?purpose=showcase-photo`, { method: "POST", body });
};
