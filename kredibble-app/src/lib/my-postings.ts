import { authStore, type Applicant, type PostedOpportunity } from '../constants/authStore';
import { Colors } from '../constants/design';
import { getAllOpportunities, getApplicants } from './api';
import { postingReview } from './posting-review';

/** The signed-in employer: their account and their company profile. */
export type PostingOwner = { userId?: string; companyId?: string };

const idOf = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'object') {
    const record = value as { _id?: unknown; id?: unknown };
    return String(record._id ?? record.id ?? '');
  }
  return String(value);
};

/**
 * True when this employer made the posting. The server sends an employer every public listing as well as their own, so each screen that says
 * "your posts" has to narrow the list with this. Without a known owner nothing is theirs.
 */
export function isOwnPosting(posting: Record<string, any>, owner: PostingOwner): boolean {
  const ownerIds = [owner.userId, owner.companyId].filter((id): id is string => !!id);
  if (ownerIds.length === 0) return false;
  const postingIds = [idOf(posting.createdBy), idOf(posting.hirerId), idOf(posting.hirerId?.userId)].filter(Boolean);
  return postingIds.some((id) => ownerIds.includes(id));
}

/** A listing from the server with the fields the employer screens draw, and everything else it carries (the edit form reads those). */
export function toPosting(item: Record<string, any>, applicants: Applicant[] = []): PostedOpportunity {
  const company = item.company || authStore.company?.name || '';
  return {
    ...item,
    id: String(item.id ?? item._id),
    title: item.title || 'Untitled post',
    type: String(item.type ?? ''),
    company,
    location: item.location || '',
    description: item.description || '',
    logoColor: item.logoColor || Colors.primary,
    initial: item.initial || (company || item.title || '?').trim().charAt(0).toUpperCase(),
    applicants,
    applicantsCount: Math.max(applicants.length, Number(item.applicantsCount) || 0),
    date: item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '',
  };
}

/** How many of these posts people can see now (approved and published). */
export const livePostingCount = (postings: Pick<PostedOpportunity, 'moderationStatus'>[]): number =>
  postings.filter((posting) => postingReview(posting).tone === 'live').length;

/**
 * Loads the signed-in employer's own posts with their applicants and keeps them in the store. Rejects when the posts cannot be loaded, so a
 * screen can say so; applicants that cannot be loaded leave the count the listing carries.
 */
export async function loadMyPostings(): Promise<PostedOpportunity[]> {
  const owner: PostingOwner = { userId: authStore.user?.id, companyId: authStore.company?.id };
  const own = (await getAllOpportunities()).filter((item) => isOwnPosting(item, owner));
  const postings = await Promise.all(
    own.map(async (item) => {
      const applicants = await getApplicants(String(item.id ?? item._id)).catch(() => []);
      return toPosting(item, Array.isArray(applicants) ? applicants : []);
    }),
  );
  // Someone else may have signed in while this was loading.
  if (authStore.user?.id === owner.userId) authStore.setOpportunities(postings);
  return postings;
}
