import type { ImageSourcePropType } from 'react-native';
import type { ChipField, FacetField } from '../lib/opportunityListing';

/**
 * The eight opportunity categories of the Opportunities screen. The same list as the admin dashboard's Opportunities queue tabs and "Opportunity
 * type", and as the API's counts (kredibble-backend/src/lib/opportunity-categories.js): keep the three in step.
 *
 * - `photo`: the real photo on the category's tile (no cartoon or 3D artwork). The title and the number of listings are drawn on top of it.
 * - `key`: the category, also the key of its count in GET /opportunities/category-counts.
 * - `apiTypes`: the opportunity types the category's list asks the API for (the API matches a type's singular and plural spelling).
 * - `route`: the screen a card opens. Every category shows the same list (CategoryList); events, funding and jobs have their own address for it.
 */
export interface OpportunityCategory {
  key: string;
  title: string;
  photo: ImageSourcePropType;
  apiTypes: string[];
  route: string;
  /**
   * The category's list screen: the search hint, what one listing is called, the facts a card shows (in this order, the first four that the listing
   * has), the details the filter offers, and the label of its certificate switch when it has one.
   */
  list: { placeholder: string; noun: string; chips: ChipField[]; facets: FacetField[]; certificate?: string };
}

export const OPPORTUNITY_CATEGORIES: OpportunityCategory[] = [
  { key: 'events', title: 'Events', photo: require('../../assets/images/photos/events.jpg'), apiTypes: ['event', 'competition'], route: '/events', list: { placeholder: 'Search events', noun: 'event', chips: ['format', 'duration', 'cost', 'place'], facets: ['funding', 'focus'] } },
  { key: 'volunteer', title: 'Volunteering', photo: require('../../assets/images/photos/volunteering.jpg'), apiTypes: ['volunteer'], route: '/opportunities/category?key=volunteer', list: { placeholder: 'Search volunteer roles', noun: 'volunteer role', chips: ['focus', 'format', 'duration', 'certificate', 'place', 'cost'], facets: ['focus'], certificate: 'Certificate or training provided' } },
  { key: 'funding', title: 'Funding', photo: require('../../assets/images/photos/funding.jpg'), apiTypes: ['grant'], route: '/grants', list: { placeholder: 'Search funding', noun: 'grant', chips: ['format', 'duration', 'cost', 'place'], facets: ['funding', 'level', 'focus'] } },
  { key: 'jobs', title: 'Careers', photo: require('../../assets/images/photos/careers.jpg'), apiTypes: ['jobs', 'internships'], route: '/jobs', list: { placeholder: 'Search jobs and internships', noun: 'role', chips: ['format', 'duration', 'cost', 'place'], facets: ['level', 'focus'] } },
  { key: 'scholarships', title: 'Scholarships', photo: require('../../assets/images/photos/scholarships.jpg'), apiTypes: ['scholarship'], route: '/opportunities/category?key=scholarships', list: { placeholder: 'Search scholarships', noun: 'scholarship', chips: ['funding', 'level', 'focus', 'place', 'duration', 'format'], facets: ['funding', 'level', 'focus'] } },
  { key: 'fellowships', title: 'Programmes', photo: require('../../assets/images/photos/programmes.jpg'), apiTypes: ['fellowship'], route: '/opportunities/category?key=fellowships', list: { placeholder: 'Search fellowships and exchanges', noun: 'fellowship', chips: ['funding', 'level', 'duration', 'focus', 'format', 'place'], facets: ['funding', 'level', 'focus'] } },
  { key: 'training', title: 'Training', photo: require('../../assets/images/photos/training.jpg'), apiTypes: ['training', 'training-workshop'], route: '/opportunities/category?key=training', list: { placeholder: 'Search training and workshops', noun: 'training', chips: ['funding', 'level', 'format', 'certificate', 'duration', 'focus', 'place'], facets: ['funding', 'level', 'focus'], certificate: 'Certificate offered' } },
  { key: 'mentorship', title: 'Mentorship', photo: require('../../assets/images/photos/mentorship.jpg'), apiTypes: ['mentorship'], route: '/opportunities/category?key=mentorship', list: { placeholder: 'Search mentorship programmes', noun: 'mentorship programme', chips: ['funding', 'focus', 'format', 'duration', 'place'], facets: ['funding', 'focus'] } },
];

export const getOpportunityCategory = (key: string | undefined): OpportunityCategory | undefined =>
  OPPORTUNITY_CATEGORIES.find((category) => category.key === key);

/**
 * The type a new listing of each category is saved with. Jobs, internships, events and grants keep the spelling the app has always used; the API matches
 * the singular and the plural of a type, so both read the same.
 */
export const CREATE_TYPE: Record<string, string> = {
  events: 'events',
  volunteer: 'volunteer',
  funding: 'grants',
  jobs: 'jobs',
  scholarships: 'scholarship',
  fellowships: 'fellowship',
  training: 'training',
  mentorship: 'mentorship',
};

/** The category a stored type belongs to, whatever its spelling ("grant", "grants", "training-workshop"), or undefined for a type that is in none. */
export const categoryOfApiType = (type: string | undefined): OpportunityCategory | undefined => {
  const value = String(type ?? '').toLowerCase();
  const singular = (name: string) => name.replace(/s$/, '');
  return OPPORTUNITY_CATEGORIES.find((category) => category.apiTypes.some((known) => known === value || singular(known) === singular(value)));
};
