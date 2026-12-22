import { categoryOfApiType, getOpportunityCategory } from '../constants/opportunityCategories';
import {
  cardChips, daysLeft, deadlineBadge, eventBadge, formatDeadline, formatLabel, grantDeadlineLabel, isGrantEnded, orgOf, placeOf,
  type DeadlineTone, type Listing,
} from './opportunityListing';

/** What the card and the list need to know about one listing, whatever its category. */
export type ListingSummary = {
  savedType: 'jobs' | 'internships' | 'events' | 'grants';
  typeLabel: string;
  organization: string;
  facts: string[];
  /** Null for a job or grant without a closing date. */
  status: { text: string; tone: DeadlineTone } | null;
  /** The page a tap opens. */
  pathname: '/jobs/[id]' | '/events/[id]' | '/grants/[id]' | '/opportunities/listing/[id]';
};

const JOB_TYPE_LABELS: Record<string, string> = { 'full-time': 'Full-time', 'part-time': 'Part-time', contract: 'Contract', internship: 'Internship', freelance: 'Freelance' };
const PROGRAMME_LABELS: Record<string, string> = { volunteer: 'Volunteering', scholarships: 'Scholarship', fellowships: 'Programme', training: 'Training', mentorship: 'Mentorship' };

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "Accra, Ghana · Full-time": only what the listing says, never a stand-in. */
const joined = (...parts: (string | null | undefined)[]): string => parts.filter(Boolean).join(' · ');

const dayOf = (value: unknown): number => {
  const date = new Date(typeof value === 'string' ? value : NaN);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/**
 * Sums a listing up for its card. `categoryKey` names the list it came from; without it the category is read from the listing's type (items of the
 * older events and grants collections have no such type, so their lists pass the key).
 */
export function listingSummary(item: Listing, categoryKey?: string, now: Date = new Date()): ListingSummary {
  const category = getOpportunityCategory(categoryKey) ?? categoryOfApiType(item.type);
  const deadline = formatDeadline(item);
  if (category?.key === 'events') {
    const when = item.eventDateTime || item.date;
    const price = item.price === undefined || item.price === null ? '' : String(item.price).trim();
    return {
      savedType: 'events',
      typeLabel: 'Event',
      organization: item.organizer || orgOf(item),
      facts: [joined(when, item.eventRegion || placeOf(item)), /^\d/.test(price) ? `Ticket: ${price}` : capitalised(price)].filter(Boolean),
      status: eventBadge(item, now),
      pathname: '/events/[id]',
    };
  }
  if (category?.key === 'funding') {
    const closes = grantDeadlineLabel(item);
    return {
      savedType: 'grants',
      typeLabel: 'Funding',
      organization: item.org || orgOf(item) || item.funder || '',
      facts: [closes ? `Deadline: ${closes}` : '', placeOf(item) ?? ''].filter(Boolean),
      status: isGrantEnded(item, now) ? { text: 'Ended', tone: 'closed' } : deadline ? deadlineBadge(item, now) : null,
      pathname: '/grants/[id]',
    };
  }
  if (category?.key === 'jobs') {
    const isInternship = /^internship/i.test(String(item.type));
    const jobType = String(item.jobType || item.employmentType || item.workType || '');
    return {
      savedType: isInternship ? 'internships' : 'jobs',
      typeLabel: isInternship ? 'Internship' : 'Job',
      organization: orgOf(item),
      facts: [joined(placeOf(item), JOB_TYPE_LABELS[jobType.toLowerCase()] ?? jobType)].filter(Boolean),
      status: deadline ? deadlineBadge(item, now) : null,
      pathname: '/jobs/[id]',
    };
  }
  return {
    savedType: 'jobs',
    typeLabel: PROGRAMME_LABELS[category?.key ?? ''] ?? 'Programme',
    organization: orgOf(item),
    facts: cardChips(item, category?.list.chips ?? ['format', 'duration', 'cost', 'place']).slice(0, 2),
    status: deadlineBadge(item, now),
    pathname: '/opportunities/listing/[id]',
  };
}

/** Days until the listing closes, or until its event day when it has no deadline. Null when it has neither. */
const daysToGo = (item: Listing, now: Date): number | null => {
  const left = daysLeft(item, now);
  if (left !== null) return left;
  const day = dayOf(item.eventAt);
  return Number.isNaN(day) ? null : Math.round((day - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
};

export const isOver = (item: Listing, categoryKey?: string, now: Date = new Date()): boolean => listingSummary(item, categoryKey, now).status?.tone === 'closed';

/** Open listings first, the soonest closing first; then the ones without a date; closed and past ones last. */
export function bySoonest(items: Listing[], categoryKey?: string, now: Date = new Date()): Listing[] {
  const ranked = items.map((item) => {
    const days = daysToGo(item, now);
    return { item, days: days ?? 0, rank: isOver(item, categoryKey, now) ? 2 : days === null ? 1 : 0 };
  });
  // Closed listings: the one that closed last comes first.
  return ranked.sort((a, b) => a.rank - b.rank || (a.rank === 2 ? b.days - a.days : a.days - b.days)).map(({ item }) => item);
}

/** The listings that can still be applied to. */
export const stillOpen = (items: Listing[], categoryKey?: string, now: Date = new Date()): Listing[] => items.filter((item) => !isOver(item, categoryKey, now));

/** True when the search words are in the title, organisation, description, place or format. */
export function matchesQuery(item: Listing, query: string): boolean {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  return [item.title, orgOf(item), item.org, item.funder, item.description, item.location, item.country, item.eventRegion, formatLabel(item)].some((value) => String(value ?? '').toLowerCase().includes(term));
}
