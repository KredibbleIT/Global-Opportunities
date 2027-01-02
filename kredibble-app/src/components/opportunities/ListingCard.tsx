import { useRouter } from 'expo-router';
import { listingSummary } from '../../lib/listing-card';
import type { Listing } from '../../lib/opportunityListing';
import { OpportunityCard, pictureOf } from './OpportunityCard';

/** The card of any listing: it works out its deadline and fact, and opens the right page. */
export function ListingCard({ item, categoryKey }: { item: Listing; categoryKey?: string }) {
  const router = useRouter();
  const { savedType, typeLabel, organization, when, fact, pathname } = listingSummary(item, categoryKey);
  const id = String(item.id ?? item._id);
  return (
    <OpportunityCard
      id={id}
      savedType={savedType}
      title={item.title}
      organization={organization}
      typeLabel={typeLabel}
      imageUrl={pictureOf(item)}
      when={when}
      fact={fact}
      onPress={() => router.push({ pathname, params: { id, ...(categoryKey ? { key: categoryKey } : {}) } } as never)}
    />
  );
}
