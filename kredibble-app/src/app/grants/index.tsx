import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { previewText } from '../../lib/rich-text';
import { Colors } from '../../constants/design';
import { ListingTile } from '../../components/opportunities/ListingTile';
import { listingCoverOf } from '../../lib/listing-image';
import { grantDeadlineLabel, isGrantEnded } from '../../lib/opportunityListing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, SlidersHorizontal, Search, Bookmark } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { profileStore } from '../../constants/mockProfile';
import { useToast } from '../../components/ui/ToastProvider';
import { getGrants } from '../../lib/api';
import { viewedByLabel } from '../../lib/views';
import { MatchBadge } from '../../components/ui/MatchBadge';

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
};

const StatusBadge = ({ grant }: { grant: GrantCardData }) => {
  if (grant.status === 'ended') {
    return (
      <View style={{
        backgroundColor: '#FEE2E2', borderRadius: 8,
        paddingHorizontal: 14, paddingVertical: 8,
      }}>
        <Text style={{ fontSize: 10, color: '#DC2626', fontWeight: '500' }} className="font-sans">
          Ended
        </Text>
      </View>
    );
  }
  // Live grants without a deadline show no badge rather than "Deadline: undefined".
  if (!grant.deadline) return null;
  return (
    <View style={{
      backgroundColor: '#DCFCE7', borderRadius: 8,
      paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center',
    }}>
      <Text style={{ fontSize: 9, color: '#16A34A' }} className="font-sans">Deadline:</Text>
      <Text style={{ fontSize: 10, color: '#16A34A', fontWeight: '500' }} className="font-sans">
        {grant.deadline}
      </Text>
    </View>
  );
};

export const GrantCard = ({ grant, onPress }: { grant: GrantCardData; onPress: () => void }) => {
  const { showToast } = useToast();
  const [isSaved, setIsSaved] = useState(profileStore.isSaved(grant.id, 'grants'));

  useEffect(() => {
    const unsubscribe = profileStore.subscribe(() => {
      setIsSaved(profileStore.isSaved(grant.id, 'grants'));
    });
    return unsubscribe;
  }, [grant.id]);

  const handleToggleSave = () => {
    profileStore.toggleSaved(grant.id, 'grants');
    if (!isSaved) {
      showToast('Opportunity saved to your profile', 'success');
    } else {
      showToast('Removed from saved opportunities', 'info');
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 16,
        marginBottom: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <ListingTile uri={grant.imageUri} initial={grant.initial} color={grant.logoColor} size={37} radius={12} fontSize={16} style={{ marginRight: 8 }} />

        <View style={{ flex: 1, marginRight: 8 }}>
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '500', color: '#1A1A1A' }} className="font-sans">
            {grant.title}
          </Text>
          <Text style={{ fontSize: 12, fontWeight: '500', color: '#8A8D9F', marginTop: 2 }} className="font-sans">
            {grant.org}
          </Text>
        </View>

        <TouchableOpacity 
          onPress={handleToggleSave}
          style={{
            width: 34, height: 34, borderRadius: 17,
            borderWidth: 1, borderColor: isSaved ? Colors.primary : '#E5E6F2',
            backgroundColor: isSaved ? Colors.primary : 'transparent',
            justifyContent: 'center', alignItems: 'center',
          }}
        >
          <Bookmark size={16} color={isSaved ? "#FFFFFF" : "#8A8D9F"} fill={isSaved ? "#FFFFFF" : "transparent"} />
        </TouchableOpacity>
      </View>

    <Text
      style={{ fontSize: 10, color: '#8A8D9F', marginTop: 10, lineHeight: 16 }}
      numberOfLines={2}
      className="font-sans"
    >
      {previewText(grant.description)}
    </Text>

    <View style={{ height: 1, backgroundColor: '#E5E6F2', marginTop: 10 }} />

    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 10, color: '#8A8D9F' }} className="font-sans">{grant.viewed}</Text>
        <MatchBadge id={grant.id} />
      </View>
      <StatusBadge grant={grant} />
      </View>
    </TouchableOpacity>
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
