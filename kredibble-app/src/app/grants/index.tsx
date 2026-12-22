import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Colors } from '../../constants/design';
import { listingCoverOf } from '../../lib/listing-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, SlidersHorizontal, Search } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { getGrants } from '../../lib/api';
import { viewedByLabel } from '../../lib/views';
import { OpportunityCard, pictureOf } from '../../components/opportunities/OpportunityCard';
import { deadlineBadge, formatDeadline, grantDeadlineLabel, isGrantEnded } from '../../lib/opportunityListing';

// ─── Shared grant data ────────────────────────────────────────────────────────

// ─── Components ───────────────────────────────────────────────────────────────

export type GrantCardData = {
  id: string;
  title: string;
  org: string;
  logoColor?: string;
  initial?: string;
  imageUri?: string | null;
  description: string;
  viewed?: string;
  status?: 'ended' | 'deadline';
  deadline?: string;
  imageUrl?: string | null;
};

export const GrantCard = ({ grant, onPress }: { grant: GrantCardData; onPress: () => void }) => {
  const badge = grant.status === 'ended' ? { text: 'Ended', tone: 'closed' as const } : grant.deadline ? deadlineBadge({ deadline: grant.deadline }) : null;
  return (
    <OpportunityCard
      id={grant.id}
      savedType="grants"
      title={grant.title}
      organization={grant.org}
      typeLabel="Funding"
      imageUrl={grant.imageUrl}
      facts={grant.deadline ? [`Deadline: ${formatDeadline({ deadline: grant.deadline }) ?? grant.deadline}`] : []}
      status={badge}
      viewedBy={grant.viewed}
      onPress={onPress}
    />
  );
};

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function GrantsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filterCount?: string; query?: string }>();
  const filterCount = parseInt(params.filterCount ?? '0', 10);
  
  const [liveGrants, setLiveGrants] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const fetchGrants = async () => {
      setIsLoading(true);
      try {
        const data = await getGrants({
          q: params.query
        });
        setLiveGrants(data);
      } catch (err) {
        console.error("Failed to fetch grants:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchGrants();
  }, [params.query]);

  const displayGrants: GrantCardData[] = liveGrants.map(j => ({
    id: j.id,
    title: j.title,
    org: j.org || j.company || j.funder || 'Organization',
    logoColor: j.logoColor || Colors.purple700,
    initial: (j.org || j.company || j.funder || 'G').charAt(0).toUpperCase(),
    imageUri: listingCoverOf(j),
    description: j.description || '',
    viewed: viewedByLabel(j.viewersCount),
    status: isGrantEnded(j) ? 'ended' : 'deadline',
    deadline: grantDeadlineLabel(j),
    imageUrl: pictureOf(j),
  }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities')} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2', backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center' }}>
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1A1A1A' }} className="font-sans">
          Grants
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {/* Search bar */}
        <View
          style={{
            flexDirection: 'row', alignItems: 'center',
            backgroundColor: '#FFFFFF', borderRadius: 15,
            paddingHorizontal: 16, height: 50, marginBottom: 20,
          }}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/grants/search' as any)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
          >
            <Search size={18} color="#A1A1AA" style={{ marginRight: 10 }} />
            <Text style={{ fontSize: 14, color: params.query ? '#1A1A1A' : '#A1A1AA' }} className="font-sans">
              {params.query || 'Browse for grants'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push('/grants/filter' as any)}>
            <View>
              <SlidersHorizontal size={18} color={Colors.primary} />
              {filterCount > 0 && (
                <View style={{
                  position: 'absolute', top: -5, right: -5,
                  backgroundColor: Colors.primary, borderRadius: 9999,
                  width: 14, height: 14, justifyContent: 'center', alignItems: 'center',
                }}>
                  <Text style={{ color: '#FFF', fontSize: 8, fontWeight: 'bold' }}>{filterCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </View>

        {/* Grant cards */}
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">Loading grants...</Text>
          </View>
        ) : displayGrants.length > 0 ? (
          displayGrants.map(grant => (
            <GrantCard
              key={grant.id}
              grant={grant}
              onPress={() => router.push({ pathname: '/grants/[id]', params: { id: grant.id } })}
            />
          ))
        ) : (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">No grants available at the moment.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
