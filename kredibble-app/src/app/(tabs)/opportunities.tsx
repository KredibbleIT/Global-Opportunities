import { useState, useEffect, useCallback } from 'react';
import { previewText } from '../../lib/rich-text';
import { Colors } from '../../constants/design';
import { listingCoverOf } from '../../lib/listing-image';
import { View, Text, TouchableOpacity, ScrollView, Image, ActivityIndicator, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Briefcase } from 'lucide-react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { authStore } from '../../constants/authStore';
import { getAllOpportunities, getOpportunityCategoryCounts } from '../../lib/api';
import { loadMyPostings } from '../../lib/my-postings';
import { postingReview } from '../../lib/posting-review';
import { PostingStatusPill } from '../../components/opportunities/PostingStatusPill';
import { OPPORTUNITY_CATEGORIES, categoryOfApiType, getOpportunityCategory, type OpportunityCategory } from '../../constants/opportunityCategories';
import { viewedByLabel } from '../../lib/views';
import { OpportunityCard, pictureOf } from '../../components/opportunities/OpportunityCard';
import { byMatch, useMatches } from '../../lib/matches';

// ─── Logo ─────────────────────────────────────────────────────────────────────

const LogoSVG = () => (
  <Image 
    source={require('../../../assets/images/logo.png')} 
    style={{ width: 40, height: 40, borderRadius: 20 }} 
    resizeMode="contain" 
  />
);

// ─── Category cards ───────────────────────────────────────────────────────────

// The eight categories: each is its own card artwork with the title and the number of listings on top. The numbers are the listings the admin dashboard has
// approved for the app (GET /opportunities/category-counts), so they change as the admin posts; they are never part of the artwork.
const CategoryCard = ({ category, count, onPress }: { category: OpportunityCategory; count: number | undefined; onPress: () => void }) => {
  // Two cards across with 20px side padding and a 20px gap: the artwork gets that exact size (a percentage size is not reliable here).
  const { width } = useWindowDimensions();
  const cardWidth = (width - 60) / 2;
  // The artwork is 328 x 250: the card keeps that shape, so nothing of the icon is cut off.
  const cardHeight = Math.round((cardWidth * 250) / 328);
  return (
  <TouchableOpacity
    activeOpacity={0.85}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={count === undefined ? category.title : `${category.title}, ${count} listings`}
    style={{ width: cardWidth, height: cardHeight, borderRadius: 16, overflow: 'hidden', padding: 14, justifyContent: 'space-between' }}
  >
    {/* This category's card artwork (purple, with its 3D icon); the title and the number go on top */}
    <Image source={category.card} style={{ position: 'absolute', width: cardWidth, height: cardHeight }} resizeMode="cover" />
    <Text numberOfLines={3} style={{ color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '500', width: '78%' }} className="font-sans">
      {category.title}
    </Text>
    <Text style={{ color: '#FFFFFF', fontSize: 24, lineHeight: 28, fontWeight: '700' }} className="font-sans">
      {count === undefined ? '' : count}
    </Text>
  </TouchableOpacity>
  );
};

// ─── Job cards ────────────────────────────────────────────────────────────────

type Job = {
  id: string;
  title: string;
  location: string;
  company: string;
  logoColor: string;
  initial: string;
  imageUri: string | null;
  description: string;
  viewed: string;
  imageUrl: string | null;
};

// Real listings from the API, so saved ids match the Saved opportunities list.
const toJob = (o: any): Job => ({
  id: String(o.id || o._id),
  title: o.title,
  location: o.location || 'Remote',
  company: o.company || 'Company',
  logoColor: o.logoColor || Colors.primary,
  initial: (o.company || 'J').charAt(0).toUpperCase(),
  imageUri: listingCoverOf(o),
  description: o.description || '',
  viewed: viewedByLabel(o.viewersCount),
  imageUrl: pictureOf(o),
});

const JobCard = ({ job, onPress }: { job: Job; onPress: () => void }) => (
  <OpportunityCard
    id={job.id}
    savedType="jobs"
    title={job.title}
    organization={job.company}
    typeLabel="Job"
    imageUrl={job.imageUrl}
    facts={job.location ? [job.location] : []}
    viewedBy={job.viewed}
    onPress={onPress}
  />
);

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function OpportunitiesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const viewMode = params.view;
  const [role, setRole] = useState(authStore.role);
  const [opps, setOpps] = useState(authStore.opportunities);
  const [postsState, setPostsState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [recommended, setRecommended] = useState<Job[]>([]);
  const [recommendedLoading, setRecommendedLoading] = useState(true);
  const { scores } = useMatches();
  const [counts, setCounts] = useState<Record<string, number> | undefined>(undefined);
  // The hirer's Active Posts are grouped in the same eight categories as the admin's Opportunities queue.
  const [recruiterActiveKey, setRecruiterActiveKey] = useState<string>('all');
  const showAllPosts = recruiterActiveKey === 'all';
  const recruiterCategory = getOpportunityCategory(recruiterActiveKey) ?? OPPORTUNITY_CATEGORIES[0];

  useEffect(() => {
    // State is initialised from authStore; the subscription keeps it in sync.
    const unsubscribe = authStore.subscribe(() => {
      setRole(authStore.role);
      setOpps([...authStore.opportunities]);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // The employer's own posts, read again each time the screen comes into view.
  const loadPosts = useCallback(() => {
    loadMyPostings()
      .then(() => setPostsState('ready'))
      .catch(() => setPostsState('failed'));
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (role === 'hirer') loadPosts();
    }, [role, loadPosts])
  );

  // The category numbers load each time the screen comes into view, so a listing the admin approved since shows when the person returns.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getOpportunityCategoryCounts()
        .then((data) => { if (active) setCounts(data); })
        .catch(() => { /* keep the last numbers; the cards still open */ });
      return () => { active = false; };
    }, [])
  );

  useEffect(() => {
    let active = true;
    getAllOpportunities({ type: 'jobs' })
      .then((data: any) => { if (active) setRecommended((Array.isArray(data) ? data : []).map(toJob)); })
      .catch(() => {})
      .finally(() => { if (active) setRecommendedLoading(false); });
    return () => { active = false; };
  }, []);
  if (role === 'hirer') {
    if (viewMode !== 'all') {
      const filteredOpps = showAllPosts ? opps : opps.filter((opp) => categoryOfApiType(opp.type)?.key === recruiterCategory.key);

      // ─── ACTIVE LISTINGS FEED ─────────────────────────────────────────
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right']}>
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 12,
            }}
          >
            <View style={{ width: 60, alignItems: 'flex-start' }}>
              <LogoSVG />
            </View>
            <Text
              style={{
                flex: 1,
                textAlign: 'center',
                fontSize: 17,
                fontWeight: '600',
                color: '#1A1A1A',
              }}
              className="font-sans"
            >
              My posts
            </Text>
            <View style={{ width: 60, alignItems: 'flex-end' }}>
              <TouchableOpacity
                onPress={() => router.push('/opportunities/create')}
                style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, gap: 4 }}
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#FFFFFF' }} className="font-sans">Post</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
            {/* Category Tabs Selector */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityRole="tablist"
              style={{ marginHorizontal: -20, marginBottom: 20, flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
            >
              <TouchableOpacity
                testID="posts-tab-all"
                accessibilityRole="tab"
                accessibilityState={{ selected: showAllPosts }}
                onPress={() => setRecruiterActiveKey('all')}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: showAllPosts ? Colors.primary : '#FFFFFF',
                  borderWidth: 1,
                  borderColor: showAllPosts ? Colors.primary : '#E5E6F2',
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: showAllPosts ? '600' : '500', color: showAllPosts ? '#FFFFFF' : '#8A8D9F' }} className="font-sans">
                  {opps.length > 0 ? `All (${opps.length})` : 'All'}
                </Text>
              </TouchableOpacity>
              {OPPORTUNITY_CATEGORIES.map((category) => {
                const isActive = !showAllPosts && recruiterCategory.key === category.key;
                const count = opps.filter((opp) => categoryOfApiType(opp.type)?.key === category.key).length;
                return (
                  <TouchableOpacity
                    key={category.key}
                    testID={`posts-tab-${category.key}`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    onPress={() => setRecruiterActiveKey(category.key)}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      borderRadius: 12,
                      backgroundColor: isActive ? Colors.primary : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: isActive ? Colors.primary : '#E5E6F2',
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: isActive ? '600' : '500', color: isActive ? '#FFFFFF' : '#8A8D9F' }} className="font-sans">
                      {count > 0 ? `${category.title} (${count})` : category.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {postsState === 'loading' && opps.length === 0 ? (
              <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
            ) : postsState === 'failed' && opps.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 60 }}>
                <Text style={{ fontSize: 14, color: Colors.textMuted }} className="font-sans">Could not load your posts.</Text>
                <TouchableOpacity onPress={() => { setPostsState('loading'); loadPosts(); }} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.primary }} className="font-sans">Try again</Text>
                </TouchableOpacity>
              </View>
            ) : filteredOpps.length === 0 ? (
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 80 }}>
                <Briefcase size={64} color="#A1A1AA" style={{ marginBottom: 16 }} />
                <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#1A1A1A' }} className="font-sans">No posts yet</Text>
                <Text style={{ fontSize: 12, color: '#8A8D9F', marginTop: 4, textAlign: 'center' }} className="font-sans">
                  Tap &quot;+ Post&quot; above to add your first post{showAllPosts ? '.' : ` in ${recruiterCategory.title}.`}
                </Text>
              </View>
            ) : (
              <View>
                {filteredOpps.map((opp) => (
                  <TouchableOpacity
                    key={opp.id}
                    onPress={() => router.push({ pathname: '/opportunities/[id]', params: { id: opp.id } })}
                    activeOpacity={0.85}
                    style={{ 
                      backgroundColor: '#FFFFFF',
                      borderRadius: 16,
                      padding: 16,
                      marginBottom: 12,
                    }}
                  >
                    {/* Event Banner (only for events with a banner) */}
                    {opp.type === 'events' && opp.eventBannerUri && (
                      <Image
                        source={{ uri: opp.eventBannerUri }}
                        style={{
                          width: '100%',
                          height: 110,
                          borderRadius: 10,
                          marginBottom: 12,
                          backgroundColor: Colors.primaryTransparent,
                        }}
                        resizeMode="cover"
                      />
                    )}
                    {/* Top Row: Logo, Title/Location, Type Badge */}
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                      {opp.type === 'grants' && opp.grantLogoUri ? (
                        <Image
                          source={{ uri: opp.grantLogoUri }}
                          style={{
                            width: 37, height: 37, borderRadius: 18,
                            marginRight: 8,
                            backgroundColor: Colors.primaryTransparent,
                          }}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={{
                          width: 37, height: 37, borderRadius: 12,
                          backgroundColor: opp.logoColor,
                          justifyContent: 'center', alignItems: 'center',
                          marginRight: 8,
                        }}>
                          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' }}>{opp.initial}</Text>
                        </View>
                      )}

                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '500', color: '#1A1A1A' }} className="font-sans">
                          {opp.title}
                          {!!opp.location && <Text style={{ color: Colors.textMuted, fontWeight: '400' }}> · {opp.location}</Text>}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '400', color: '#8A8D9F', marginTop: 2 }} className="font-sans">
                          {opp.company}
                        </Text>
                      </View>

                      <View style={{ backgroundColor: Colors.primaryTransparent, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Text style={{ fontSize: 11, color: Colors.primary, fontWeight: '600' }} className="font-sans">{categoryOfApiType(opp.type)?.title ?? opp.type}</Text>
                      </View>
                    </View>

                    <View style={{ marginTop: 10 }}>
                      <PostingStatusPill review={postingReview(opp)} testID={`post-status-${opp.id}`} />
                    </View>
                    {postingReview(opp).tone === 'rejected' && (
                      <Text style={{ fontSize: 13, lineHeight: 18, color: Colors.error, marginTop: 6 }} className="font-sans">{postingReview(opp).reason}</Text>
                    )}

                    {/* Description */}
                    <Text
                      style={{ fontSize: 13, fontWeight: '400', color: Colors.textMuted, marginTop: 10, lineHeight: 18 }}
                      numberOfLines={2}
                      className="font-sans"
                    >
                      {previewText(opp.description)}
                    </Text>

                    {/* Divider */}
                    <View style={{ height: 1, backgroundColor: '#E5E6F2', marginTop: 10 }} />

                    {/* Footer */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontSize: 12, color: Colors.textMuted }} className="font-sans">
                          {viewedByLabel((opp as { viewersCount?: number }).viewersCount)}
                        </Text>
                      </View>

                      <View style={{
                        flexDirection: 'row', alignItems: 'center', gap: 4,
                        backgroundColor: Colors.primaryTransparent, borderRadius: 9999,
                        paddingHorizontal: 12, paddingVertical: 5,
                      }}>
                        <Text style={{ fontSize: 12, color: Colors.primary, fontWeight: '500' }} className="font-sans">
                          {opp.applicantsCount === 0 ? 'No applicants yet' : `Review ${opp.applicantsCount} applicant${opp.applicantsCount === 1 ? '' : 's'} →`}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>


        </SafeAreaView>
      );
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 12,
        }}
      >
        <View style={{ width: 60, alignItems: 'flex-start' }}>
          <LogoSVG />
        </View>
        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontSize: 17,
            fontWeight: '600',
            color: '#1A1A1A',
          }}
          className="font-sans"
        >
          Opportunities listing
        </Text>
        <View style={{ width: 60, alignItems: 'flex-end' }}>
          {role === 'hirer' ? (
            <TouchableOpacity
              onPress={() => router.push('/opportunities/create')}
              style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, gap: 4 }}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#FFFFFF' }} className="font-sans">Post</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 24 }} />
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Category grid: two across, the eight categories */}
        {Array.from({ length: OPPORTUNITY_CATEGORIES.length / 2 }, (_, row) => (
          <View key={row} style={{ flexDirection: 'row', gap: 20, marginBottom: row === OPPORTUNITY_CATEGORIES.length / 2 - 1 ? 24 : 20 }}>
            {OPPORTUNITY_CATEGORIES.slice(row * 2, row * 2 + 2).map((category) => (
              <CategoryCard
                key={category.key}
                category={category}
                count={counts?.[category.key]}
                onPress={() => router.push(category.route as any)}
              />
            ))}
          </View>
        ))}

        {/* Recommended header */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '500', color: '#1A1A1A', opacity: 0.6 }} className="font-sans">
            Recommended
          </Text>
          <TouchableOpacity onPress={() => router.push('/recommended' as any)}>
            <Text style={{ fontSize: 12, color: Colors.primary, fontWeight: '600' }} className="font-sans">
              See All
            </Text>
          </TouchableOpacity>
        </View>

        {/* Job listings */}
        {!recommendedLoading && recommended.length === 0 && (
          <Text style={{ fontSize: 13, color: '#8A8D9F', textAlign: 'center', paddingVertical: 24 }} className="font-sans">
            No recommended jobs yet.
          </Text>
        )}
        {byMatch(recommended, scores).slice(0, 5).map(job => (
          <JobCard
            key={job.id}
            job={job}
            onPress={() => router.push({ pathname: '/jobs/[id]', params: { id: job.id } })}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
