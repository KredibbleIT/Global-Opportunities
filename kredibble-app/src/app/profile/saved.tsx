import React, { useState, useEffect } from 'react';
import { Colors } from '../../constants/design';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronLeft, Bookmark } from 'lucide-react-native';
import { profileStore } from '../../constants/mockProfile';
import { getOpportunities, getOpportunityById, getEvents, getGrants } from '../../lib/api';
import { OPPORTUNITY_CATEGORIES } from '../../constants/opportunityCategories';
import type { Listing } from '../../lib/opportunityListing';
import { ListingCard } from '../../components/opportunities/ListingCard';
import { LoadFailed } from '../../components/ui/LoadFailed';

type CategoryType = 'jobs' | 'internships' | 'programmes' | 'events' | 'grants';

/** The category each tab's cards belong to; a programme's is read from its type. */
const LIST_KEY: Partial<Record<CategoryType, string>> = { jobs: 'jobs', internships: 'jobs', events: 'events', grants: 'funding' };

/** The category of a listing that has no list of its own (volunteering, scholarships, programmes, training, mentorship). */
const programmeCategoryOf = (type: unknown) => {
  const value = String(type ?? '').toLowerCase();
  return OPPORTUNITY_CATEGORIES.find(
    (category) => !['events', 'funding', 'jobs'].includes(category.key) && category.apiTypes.some((t) => value === t || value === `${t}s`),
  );
};

export default function SavedOpportunitiesScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<CategoryType>('jobs');
  const [savedItems, setSavedItems] = useState(profileStore.saved);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [groups, setGroups] = useState<Record<CategoryType, Listing[]>>({ jobs: [], internships: [], programmes: [], events: [], grants: [] });

  useEffect(() => {
    let isMounted = true;
    const fetchSavedAndCatalog = async () => {
      setLoading(true);
      try {
        // A list that cannot be read is null: with nothing to show from it, the screen says so instead of "No saved ... yet".
        const [savedLoaded, listed, eventsData, grantsData] = await Promise.all([
          profileStore.loadSaved(),
          getOpportunities().catch(() => null),
          getEvents().catch(() => null),
          getGrants().catch(() => null),
        ]);

        // A saved listing that is not on the first page of the catalogue is read by its id.
        const known = new Set([listed, eventsData, grantsData].flatMap((list: any) => (Array.isArray(list) ? list : [])).map((o: any) => String(o.id || o._id)));
        const extra = await Promise.all(
          profileStore.saved.filter((item) => item.type === 'jobs' && !known.has(item.id)).map((item) => getOpportunityById(item.id).catch(() => null)),
        );
        const oppsData = [...(Array.isArray(listed) ? listed : []), ...extra.filter(Boolean)];

        if (!isMounted) return;
        setSavedItems([...profileStore.saved]);

        const next: Record<CategoryType, Listing[]> = { jobs: [], internships: [], programmes: [], events: eventsData ?? [], grants: grantsData ?? [] };
        oppsData.forEach((item: Listing) => {
          const type = String(item.type ?? '').toLowerCase();
          if (programmeCategoryOf(type)) next.programmes.push(item);
          // Events and funding have their own tabs.
          else if (!/^(event|competition|grant)s?$/.test(type)) (type.includes('intern') ? next.internships : next.jobs).push(item);
        });
        setGroups(next);
        setFailed(!savedLoaded || !listed || !eventsData || !grantsData);

      } catch (err) {
        console.warn('Failed to fetch saved items or catalogue:', err);
        if (isMounted) setFailed(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchSavedAndCatalog();

    const unsubscribe = profileStore.subscribe(() => {
      setSavedItems([...profileStore.saved]);
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [attempt]);

  // By id only: each list already holds one kind of thing.
  const savedIds = new Set(savedItems.map((item) => String(item.id)));
  const currentList = groups[activeTab].filter((item) => savedIds.has(String(item.id ?? item._id)));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} 
          onPress={() => router.back()}
          style={styles.backButton}
          activeOpacity={0.7}
        >
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} className="font-sans">Saved opportunities</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Tabs */}
      <View style={styles.tabsContainer}>
        {(['jobs', 'internships', 'programmes', 'events', 'grants'] as CategoryType[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.activeTabButton]}
            onPress={() => setActiveTab(tab)}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab }}
            activeOpacity={0.8}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tabButtonText, activeTab === tab && styles.activeTabButtonText]} className="font-sans">
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* List */}
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 13 }} className="font-sans">Loading saved opportunities...</Text>
          </View>
        ) : currentList.length === 0 && failed ? (
          <LoadFailed what="your saved opportunities" onRetry={() => setAttempt((n) => n + 1)} />
        ) : currentList.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Bookmark size={48} color={Colors.textMuted} style={{ opacity: 0.3, marginBottom: 12 }} />
            <Text style={styles.emptyText} className="font-sans">No saved {activeTab} yet</Text>
          </View>
        ) : (
          currentList.map((item) => <ListingCard key={String(item.id ?? item._id)} item={item} categoryKey={LIST_KEY[activeTab] ?? programmeCategoryOf(item.type)?.key} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#E5E6F2',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 8,
  },
  tabButton: {
    paddingHorizontal: 16,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E6F2',
  },
  activeTabButton: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.textMuted,
  },
  activeTabButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  opportunityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  headerInfo: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1A1A1A',
    lineHeight: 18,
  },
  companyText: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  bookmarkButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBEBEE',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  descriptionText: {
    fontSize: 12,
    color: Colors.textMuted,
    lineHeight: 18,
    marginTop: 12,
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F7F7F9',
    marginVertical: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackedAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  appliedCountText: {
    fontSize: 11,
    color: Colors.textMuted,
    marginLeft: 8,
  },
  matchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  matchBadgeText: {
    fontSize: 11,
    color: Colors.success,
    fontWeight: '600',
  },
  deadlineBadge: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  deadlineBadgeText: {
    fontSize: 11,
    color: '#2E7D32',
    fontWeight: '600',
    textAlign: 'center',
  },
  endedBadge: {
    backgroundColor: '#FFEAEA',
  },
  endedBadgeText: {
    color: '#FF4D4D',
  },
  eventBanner: {
    height: 120,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 16,
    justifyContent: 'center',
  },
  eventBannerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.success,
    lineHeight: 22,
  },
  eventBannerSub: {
    fontSize: 11,
    color: '#2E7D32',
    marginTop: 6,
  },
  eventDateText: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 4,
  },
  eventFooter: {
    marginTop: 12,
    flexDirection: 'row',
  },
  freeBadge: {
    backgroundColor: '#EBEBEE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  freeBadgeText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyText: {
    fontSize: 13,
    color: Colors.textMuted,
  },
});
