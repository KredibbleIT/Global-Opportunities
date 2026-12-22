import { authStore } from '../constants/authStore';
import { createVerificationCase, getVerificationDocs, listVerificationCases, uploadFile, uploadVerificationDoc } from './api';
import type { PickedFile } from './file-picker';

/** The four documents staff check. The keys are the ones the admin dashboard's review page reads. */
export const VERIFICATION_DOCS = [
  { key: 'businessReg', label: 'Business registration document', hint: 'PDF, PNG or JPG, up to 5 MB', isImage: false },
  { key: 'orgId', label: 'Organisation ID', hint: 'PDF, PNG or JPG, up to 5 MB', isImage: false },
  { key: 'companyLogo', label: 'Company logo', hint: 'PNG or JPG, up to 5 MB', isImage: true },
  { key: 'proofOfOrg', label: 'Official proof of organisation', hint: 'Tax certificate, NGO registration or company licence. PDF, PNG or JPG, up to 5 MB', isImage: false },
] as const;
export type VerificationKey = (typeof VERIFICATION_DOCS)[number]['key'];

/**
 * Where one document stands: not sent, received and waiting for staff, approved, rejected, or lost (an older version of the app recorded the
 * file's name although the file itself never arrived).
 */
export type DocState = 'missing' | 'waiting' | 'approved' | 'rejected' | 'lost';
export type DocStates = Record<VerificationKey, DocState>;

type ServerDoc = { key?: string; status?: string; fileName?: string };
type ServerCase = { id?: string; hirerId?: unknown; overallStatus?: string };

const stateOf = (doc: ServerDoc): DocState => {
  if (doc.status === 'approved' || doc.status === 'rejected') return doc.status;
  return /^https?:\/\//i.test(String(doc.fileName ?? '')) ? 'waiting' : 'lost';
};

/** The state of each document, from the server's list (newest first, so a replaced document counts as its latest version). */
export function docStates(docs: ServerDoc[]): DocStates {
  const states: DocStates = { businessReg: 'missing', orgId: 'missing', companyLogo: 'missing', proofOfOrg: 'missing' };
  const seen = new Set<string>();
  for (const doc of docs) {
    const known = VERIFICATION_DOCS.find(({ key }) => key === doc.key);
    if (!known || seen.has(known.key)) continue;
    seen.add(known.key);
    states[known.key] = stateOf(doc);
  }
  return states;
}

/**
 * Where the company stands. Only staff can make it 'verified': their mark on the company, their decision on the request, or their approval of all
 * four documents. 'ready' means that everything is there but staff have not been asked yet.
 */
export type CompanyState = 'verified' | 'rejected' | 'review' | 'ready' | 'incomplete';

export function companyState({ docs, requested, caseStatus, verified }: { docs: DocStates; requested: boolean; caseStatus?: string; verified?: boolean }): CompanyState {
  const states = Object.values(docs);
  if (verified || caseStatus === 'approved' || states.every((state) => state === 'approved')) return 'verified';
  if (states.includes('rejected')) return 'rejected';
  if (states.some((state) => state === 'missing' || state === 'lost')) return 'incomplete';
  return requested ? 'review' : 'ready';
}

/** How many of the four documents have arrived and were not turned down. */
export const receivedCount = (docs: DocStates): number => Object.values(docs).filter((state) => state === 'waiting' || state === 'approved').length;

const ownerIdOf = (item: ServerCase): string => {
  const owner = item.hirerId as { _id?: unknown; id?: unknown } | string | null | undefined;
  return String((typeof owner === 'object' && owner ? owner._id ?? owner.id : owner) ?? '');
};

/** This employer's request for a review, looked up by the company's name, or null when staff have not been asked yet. */
async function findMyCase(): Promise<ServerCase | null> {
  const name = authStore.company?.name;
  if (!name) return null;
  const owners = [authStore.user?.id, authStore.company?.id].filter(Boolean);
  const cases: ServerCase[] = await listVerificationCases(name);
  return cases.find((item) => owners.includes(ownerIdOf(item))) ?? null;
}

export type VerificationSnapshot = { docs: DocStates; requested: boolean; caseStatus?: string };

/** Reads the documents and the request from the server. Rejects when they cannot be read, so the screen does not guess. */
export async function loadVerification(): Promise<VerificationSnapshot> {
  const userId = authStore.user?.id;
  if (!userId) throw new Error('Sign in to see your documents.');
  const [docs, mine] = await Promise.all([getVerificationDocs(userId), findMyCase()]);
  return { docs: docStates(docs), requested: !!mine, caseStatus: mine?.overallStatus };
}

/** Sends one document. The file has to arrive before anything is recorded, so a failed upload is never shown as sent. */
export async function sendVerificationDoc(key: VerificationKey, file: PickedFile): Promise<void> {
  const userId = authStore.user?.id;
  const doc = VERIFICATION_DOCS.find((entry) => entry.key === key);
  if (!userId || !doc) throw new Error('Sign in to send a document.');
  const { url } = await uploadFile(file, key === 'companyLogo' ? 'company-logos' : 'verification-docs');
  if (!url) throw new Error('The file did not arrive. Please try again.');
  await uploadVerificationDoc(userId, { key, label: doc.label, fileName: url });
}

/** Asks staff to review the company. Staff only see companies that asked, whatever documents they sent. Asking twice changes nothing. */
export async function requestVerification(): Promise<void> {
  const company = authStore.company;
  if (!company?.name) throw new Error('Add your company name in Company Profile first.');
  if (await findMyCase()) return;
  await createVerificationCase({
    name: company.name,
    industry: company.industry,
    companySize: company.companySize,
    location: company.location,
    website: company.website,
    companyEmail: company.companyEmail,
    recruiterName: company.recruiterName,
    recruiterRole: company.recruiterRole,
    recruiterEmail: company.recruiterEmail,
    submittedDate: new Date().toISOString(),
  });
}
