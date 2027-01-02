import { categoryOfApiType, getOpportunityCategory } from '../constants/opportunityCategories';
import {
  daysLeft, deadlineBadge, deadlineOf, eventBadge, formatDeadline, formatLabel, fundingOf, isGrantEnded, orgOf, placeOf,
  type DeadlineTone, type Listing,
} from './opportunityListing';

/** What the card and the list need to know about one listing, whatever its category. */
export type ListingSummary = {
  savedType: 'jobs' | 'internships' | 'events' | 'grants';
  typeLabel: string;
  organization: string;
  /** When it closes, in the words the card shows: "4 days left", "Closes today", "No closing date", "Closed 30 Nov". */
  when: { text: string; tone: DeadlineTone };
  /** The one fact beside it: what it pays, or where it is. Empty when the listing says neither. */
  fact: string;
  /** Null for a job or grant without a closing date. */
  status: { text: string; tone: DeadlineTone } | null;
  /** The page a tap opens. */
  pathname: '/jobs/[id]' | '/events/[id]' | '/grants/[id]' | '/opportunities/listing/[id]';
};

const JOB_TYPE_LABELS: Record<string, string> = { 'full-time': 'Full-time', 'part-time': 'Part-time', contract: 'Contract', internship: 'Internship', freelance: 'Freelance' };
const PROGRAMME_LABELS: Record<string, string> = { volunteer: 'Volunteering', scholarships: 'Scholarship', fellowships: 'Programme', training: 'Training', mentorship: 'Mentorship' };

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const dayOf = (value: unknown): number => {
  const date = new Date(typeof value === 'string' ? value : NaN);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Within about half a year either way a day and month can only mean one date, so the year would just take room from the fact beside it. */
const YEAR_IS_CLEAR_MS = 180 * 24 * 60 * 60 * 1000;

/** "30 Nov", or "30 Nov 2025" when it is further away than half a year. */
const shortDate = (date: Date, now: Date): string =>
  `${date.getDate()} ${MONTHS[date.getMonth()]}${Math.abs(date.getTime() - now.getTime()) < YEAR_IS_CLEAR_MS ? '' : ` ${date.getFullYear()}`}`;

/** The day an event takes place, or null when the listing has no machine-readable one. */
const eventDayOf = (item: Listing): Date | null => {
  const date = new Date(typeof item.eventAt === 'string' ? item.eventAt : NaN);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Works out the card's deadline text from the status every list already sorts and filters by, so the two never disagree. */
const whenOf = (item: Listing, status: ListingSummary['status'], isEvent: boolean, now: Date): ListingSummary['when'] => {
  const deadline = deadlineOf(item);
  const eventDay = isEvent ? eventDayOf(item) : null;
  if (status?.tone === 'closed') {
    // The date it ended, when that is in the past; a listing closed by hand may still carry a later one.
    const ended = [deadline, eventDay].find((date): date is Date => date !== null && date < now);
    return { text: ended ? `${status.text} ${shortDate(ended, now)}` : status.text, tone: 'closed' };
  }
  const left = daysLeft(item, now);
  if (left === 0) return { text: 'Closes today', tone: 'soon' };
  if (left === 1) return { text: 'Closes tomorrow', tone: 'soon' };
  if (left !== null) return { text: `${left} days left`, tone: deadlineBadge(item, now).tone };
  if (eventDay) return { text: `On ${shortDate(eventDay, now)}`, tone: 'open' };
  // "Rolling" and the like are kept as written.
  if (typeof item.deadline === 'string' && item.deadline.trim()) return { text: capitalised(item.deadline.trim()), tone: 'none' };
  return { text: isEvent ? 'Upcoming' : 'No closing date', tone: 'none' };
};

/** "Fully funded", "Accra, Ghana", "Online": tidied, because staff type these by hand ("fully funded", "Equity-free  funded", "Washington, D.C., "). */
const tidy = (text: unknown): string => capitalised(String(text ?? '').replace(/\s+/g, ' ').replace(/[\s,;]+$/, '').trim());

/** Where it takes place: a real place wins over "Online", which many listings say although they name a city. */
const whereOf = (item: Listing): string => {
  const location = tidy(item.location);
  if (/^online\b/i.test(location)) return 'Online';
  return location ? tidy(placeOf(item)) : tidy(formatLabel(item) ?? item.country);
};

const factOf = (item: Listing, categoryKey: string | undefined): string => {
  if (categoryKey === 'events') {
    const price = tidy(item.price);
    if (/^\d/.test(price)) return `Ticket: ${price}`;
    return price || tidy(fundingOf(item)) || whereOf(item) || tidy(item.eventRegion);
  }
  // People looking for work compare places first; everyone else compares what is paid for.
  if (categoryKey === 'jobs') {
    const jobType = String(item.jobType || item.employmentType || item.workType || '');
    return whereOf(item) || tidy(JOB_TYPE_LABELS[jobType.toLowerCase()] ?? jobType);
  }
  return tidy(item.budget || item.grantBudgetRange || fundingOf(item)) || whereOf(item);
};

/**
 * Sums a listing up for its card. `categoryKey` names the list it came from; without it the category is read from the listing's type (items of the
 * older events and grants collections have no such type, so their lists pass the key).
 */
export function listingSummary(item: Listing, categoryKey?: string, now: Date = new Date()): ListingSummary {
  const category = getOpportunityCategory(categoryKey) ?? categoryOfApiType(item.type);
  const key = category?.key;
  const deadline = formatDeadline(item);
  const common = (status: ListingSummary['status'], organization: string) => ({
    status,
    organization: tidy(organization),
    when: whenOf(item, status, key === 'events', now),
    fact: factOf(item, key),
  });

  if (key === 'events') {
    return { savedType: 'events', typeLabel: 'Event', pathname: '/events/[id]', ...common(eventBadge(item, now), item.organizer || orgOf(item)) };
  }
  if (key === 'funding') {
    const status = isGrantEnded(item, now) ? { text: 'Ended', tone: 'closed' as const } : deadline ? deadlineBadge(item, now) : null;
    return { savedType: 'grants', typeLabel: 'Funding', pathname: '/grants/[id]', ...common(status, item.org || orgOf(item) || item.funder || '') };
  }
  if (key === 'jobs') {
    const isInternship = /^internship/i.test(String(item.type));
    return {
      savedType: isInternship ? 'internships' : 'jobs',
      typeLabel: isInternship ? 'Internship' : 'Job',
      pathname: '/jobs/[id]',
      ...common(deadline ? deadlineBadge(item, now) : null, orgOf(item)),
    };
  }
  return {
    savedType: 'jobs',
    typeLabel: PROGRAMME_LABELS[key ?? ''] ?? 'Programme',
    pathname: '/opportunities/listing/[id]',
    ...common(deadlineBadge(item, now), orgOf(item)),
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
