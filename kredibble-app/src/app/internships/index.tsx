import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Colors } from '../../constants/design';
import { listingCoverOf } from '../../lib/listing-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, SlidersHorizontal, Search } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { getAllOpportunities } from '../../lib/api';
import { viewedByLabel } from '../../lib/views';
import { OpportunityCard, pictureOf } from '../../components/opportunities/OpportunityCard';

// ─── Shared internship data ───────────────────────────────────────────────────

export type Internship = {
  id: string;
  title: string;
  location: string;
  company: string;
  logoColor?: string;
  initial?: string;
  imageUri?: string | null;
  description: string;
  viewed?: string;
  imageUrl?: string | null;
};

// ─── Components ───────────────────────────────────────────────────────────────

export const InternshipCard = ({ item, onPress }: { item: Internship; onPress: () => void }) => (
  <OpportunityCard
    id={item.id}
    savedType="internships"
    title={item.title}
    organization={item.company}
    typeLabel="Internship"
    imageUrl={item.imageUrl}
    facts={item.location ? [item.location] : []}
    viewedBy={item.viewed}
    onPress={onPress}
  />
);

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function InternshipsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filterCount?: string; query?: string }>();
  const filterCount = parseInt(params.filterCount ?? '0', 10);
  
  const [liveInternships, setLiveInternships] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const fetchInternships = async () => {
      setIsLoading(true);
      try {
        const data = await getAllOpportunities({
          type: 'internships',
          q: params.query
        });
        setLiveInternships(data);
      } catch (err) {
        console.error("Failed to fetch internships:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchInternships();
  }, [params.query]);

  const displayInternships: Internship[] = liveInternships.map(j => ({
    id: j.id,
    title: j.title,
    location: j.location || 'Remote',
    company: j.company || 'Company',
    logoColor: j.logoColor || '#34D399',
    initial: (j.company || 'I').charAt(0).toUpperCase(),
    imageUri: listingCoverOf(j),
    description: j.description || '',
    viewed: viewedByLabel(j.viewersCount),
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
          Internships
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
            onPress={() => router.push('/internships/search' as any)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
          >
            <Search size={18} color="#A1A1AA" style={{ marginRight: 10 }} />
            <Text style={{ fontSize: 14, color: params.query ? '#1A1A1A' : '#A1A1AA' }} className="font-sans">
              {params.query || 'Browse for internships'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push('/internships/filter' as any)}>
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

        {/* Internship cards */}
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">Loading internships...</Text>
          </View>
        ) : displayInternships.length > 0 ? (
          displayInternships.map(item => (
            <InternshipCard
              key={item.id}
              item={item}
              onPress={() => router.push({ pathname: '/internships/[id]', params: { id: item.id } })}
            />
          ))
        ) : (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">No internships available at the moment.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
