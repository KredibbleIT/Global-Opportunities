import { useRouter } from 'expo-router';
import { listingSummary } from '../../lib/listing-card';
import type { Listing } from '../../lib/opportunityListing';
import { viewedByLabel } from '../../lib/views';
import { OpportunityCard, pictureOf } from './OpportunityCard';

/** The card of any listing: it works out its label, facts and closing badge, and opens the right page. */
export function ListingCard({ item, categoryKey }: { item: Listing; categoryKey?: string }) {
  const router = useRouter();
  const { savedType, typeLabel, organization, facts, status, pathname } = listingSummary(item, categoryKey);
  const id = String(item.id ?? item._id);
  return (
    <OpportunityCard
      id={id}
      savedType={savedType}
      title={item.title}
      organization={organization}
      typeLabel={typeLabel}
      imageUrl={pictureOf(item)}
      facts={facts}
      status={status}
      viewedBy={viewedByLabel(item.viewersCount)}
      onPress={() => router.push({ pathname, params: { id, ...(categoryKey ? { key: categoryKey } : {}) } } as never)}
    />
  );
}
