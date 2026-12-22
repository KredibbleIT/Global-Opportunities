import { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, useWindowDimensions, Image, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Users, TrendingUp, Bell } from 'lucide-react-native';
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { authStore } from '../../constants/authStore';
import { notificationStore } from '../../constants/mockNotifications';
import { subscribeToLiveNotifications, syncNotifications } from '../../lib/notificationSync';
import { Colors } from '../../constants/design';
import { getOpportunities } from '../../lib/api';
import { livePostingCount, loadMyPostings } from '../../lib/my-postings';
import { ProfileCompletionCard } from '../../components/profile/ProfileCompletionCard';
import { WelcomeProfileSheet } from '../../components/profile/WelcomeProfileSheet';
import { FloatingAiButton } from '../../components/ui/FloatingAiButton';

// ─── Logo ─────────────────────────────────────────────────────────────────────

const LogoSVG = () => (
  <Image 
    source={require('../../../assets/images/logo.png')} 
    style={{ width: 40, height: 40, borderRadius: 20 }} 
    resizeMode="contain" 
  />
);

// ─── Feature card ─────────────────────────────────────────────────────────────

const CARDS = [
  { title: 'Opportunities\nlisting',       emoji: '📋' },
  { title: 'Expert listing',               emoji: '⭐' },
  { title: 'Community &\nnetworking',      emoji: '🌐' },
  { title: 'Career\nresources\ncenter',    emoji: '📚' },
];

const BlurEllipse = ({ position }: { position: 'topLeft' | 'bottomRight' }) => (
  <View
    style={{
      position: 'absolute',
      ...(position === 'topLeft'
        ? { left: -(37.93 / 2), top: -(45.32 / 2) }
        : { right: -(37.93 / 2), bottom: -(45.32 / 2) }),
      width: 37.93,
      height: 45.32,
    }}
  >
    <Svg width="100%" height="100%" viewBox="0 0 37.93 45.32">
      <Defs>
        <RadialGradient
          id="smallGlow"
          cx="50%"
          cy="50%"
          rx="50%"
          ry="50%"
        >
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
          <Stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.4" />
          <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx="18.965" cy="22.66" rx="18.965" ry="22.66" fill="url(#smallGlow)" />
    </Svg>
  </View>
);

const FeatureCard = ({ title, emoji, backgroundImage, blurCircle, onPress }: { title: string; emoji?: string; backgroundImage?: any; blurCircle?: boolean; onPress?: () => void }) => (
  <TouchableOpacity
    activeOpacity={0.85}
    onPress={onPress}
    style={{
      flex: 1,
      height: 121.7,
      backgroundColor: backgroundImage ? 'transparent' : Colors.primary,
      borderRadius: 16,
      overflow: 'hidden',
    }}
  >
    {backgroundImage && (
      <Image
        source={backgroundImage}
        style={{
          position: 'absolute',
          width: '100%',
          height: '100%',
        }}
        resizeMode="cover"
      />
    )}
    <View style={{ flex: 1, padding: 16 }}>
      {blurCircle && !backgroundImage && (
        <>
          <BlurEllipse position="topLeft" />
          <BlurEllipse position="bottomRight" />
        </>
      )}
      <Text
        style={{
          color: '#FFFFFF', fontSize: 15, fontWeight: '500',
          lineHeight: 22, width: '80%',
        }}
        className="font-sans"
      >
        {title}
      </Text>
      {emoji && !backgroundImage && (
        <Text
          style={{
            position: 'absolute', bottom: -8, right: -36,
            fontSize: 80, lineHeight: 90,
          }}
        >
          {emoji}
        </Text>
      )}
    </View>
  </TouchableOpacity>
);

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  // 20px padding each side + 20px gap between columns
  const cardWidth = (width - 40 - 20) / 2;

  const [role, setRole] = useState(authStore.role);
  const [company, setCompany] = useState(authStore.company);
  const [opps, setOpps] = useState(authStore.opportunities);
  const [unreadNotifications, setUnreadNotifications] = useState(notificationStore.unreadCount);
  const [isLoading, setIsLoading] = useState(false);
  const [postsFailed, setPostsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        if (authStore.role === 'seeker') {
          const data = await getOpportunities();
          authStore.setOpportunities(data);
        } else {
          // The employer's own posts with their applicants, for the numbers below.
          setPostsFailed(false);
          await loadMyPostings();
        }
      } catch (err) {
        console.error('Failed to fetch home data:', err);
        setPostsFailed(true);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
    syncNotifications();
    // SEC-138: the API announces each new notification over the socket; refresh the bell then.
    const stopLiveNotifications = subscribeToLiveNotifications();

    // State is initialised from authStore; the subscription keeps it in sync.
    const unsubscribe = authStore.subscribe(() => {
      setRole(authStore.role);
      setCompany(authStore.company ? { ...authStore.company } : null);
      setOpps([...authStore.opportunities]);
    });
    const unsubscribeNotifications = notificationStore.subscribe(() => {
      setUnreadNotifications(notificationStore.unreadCount);
    });
    return () => {
      unsubscribe();
      unsubscribeNotifications();
      stopLiveNotifications();
    };
  }, [attempt]);

  if (role === 'hirer') {
    // Calculate totals
    const livePosts = livePostingCount(opps);
    const totalApplicants = opps.reduce((acc, o) => acc + o.applicantsCount, 0);
    
    // Calculate stages
    let countApplied = 0;
    let countShortlisted = 0;
    let countInterviewing = 0;
    let countOffered = 0;
    opps.forEach(opp => {
      opp.applicants.forEach(app => {
        if (app.status === 'Applied') countApplied++;
        if (app.status === 'Shortlisted') countShortlisted++;
        if (app.status === 'Interviewing') countInterviewing++;
        if (app.status === 'Offered') countOffered++;
      });
    });

    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right']}>
        <WelcomeProfileSheet />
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
          <View style={{ width: 40, alignItems: 'flex-start' }}>
            <LogoSVG />
          </View>
          <Text
            style={{
              fontSize: 17,
              fontWeight: '600',
              color: '#1A1A1A',
            }}
            className="font-sans"
          >
            Home
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Notifications" hitSlop={10}
            style={{ width: 40, alignItems: 'flex-end' }}
            onPress={() => router.push('/notifications' as any)}
            activeOpacity={0.7}
          >
            <View>
              <Bell size={24} color={Colors.primary} />
              {unreadNotifications > 0 && (
                <View
                  style={{
                    position: 'absolute', top: -2, right: -2,
                    width: 9, height: 9, borderRadius: 4.5,
                    backgroundColor: Colors.errorDot, borderWidth: 1.5, borderColor: '#F7F7F9',
                  }}
                />
              )}
            </View>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 100 }} showsVerticalScrollIndicator={false}>
          <View style={{ marginTop: 4 }}>
            <ProfileCompletionCard dismissible />
          </View>
          {isLoading && (
            <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 20 }} />
          )}

          {postsFailed && !isLoading && (
            <View style={{ alignItems: 'center', paddingVertical: 12 }}>
              <Text style={{ fontSize: 14, color: Colors.textMuted, textAlign: 'center' }} className="font-sans">Could not load your posts.</Text>
              <TouchableOpacity onPress={() => setAttempt((n) => n + 1)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.primary }} className="font-sans">Try again</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Analytics Section */}
          <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#1A1A1A', marginBottom: 12, marginTop: 8 }} className="font-sans">
            {company?.name || 'Dashboard'} Analytics
          </Text>

          <View style={{ flexDirection: 'row', gap: 16, marginBottom: 16 }}>
            {/* Card 1 — Active Posts */}
            <View style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#EBEBEE' }}>
              <TrendingUp size={24} color={Colors.primary} />
              <Text style={{ fontSize: 28, fontWeight: '700', color: '#1A1A1A', marginTop: 16 }} className="font-sans">{postsFailed ? '–' : livePosts}</Text>
              <Text style={{ fontSize: 13, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Live posts</Text>
            </View>
            {/* Card 2 — Total Applicants */}
            <View style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#EBEBEE' }}>
              <Users size={24} color={Colors.primary} />
              <Text style={{ fontSize: 28, fontWeight: '700', color: '#1A1A1A', marginTop: 16 }} className="font-sans">{postsFailed ? '–' : totalApplicants}</Text>
              <Text style={{ fontSize: 13, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Total Applicants</Text>
            </View>
          </View>

          {/* Pipeline Stage Tracker */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: '#EBEBEE' }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#1A1A1A', marginBottom: 16 }} className="font-sans">Applicant Pipeline</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: countApplied > 0 ? Colors.primary : Colors.textMuted }} className="font-sans">{countApplied}</Text>
                <Text style={{ fontSize: 11, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Applied</Text>
              </View>
              <View style={{ width: 1, height: 24, backgroundColor: '#EBEBEE' }} />
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: countShortlisted > 0 ? Colors.primary : Colors.textMuted }} className="font-sans">{countShortlisted}</Text>
                <Text style={{ fontSize: 11, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Shortlisted</Text>
              </View>
              <View style={{ width: 1, height: 24, backgroundColor: '#EBEBEE' }} />
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: countInterviewing > 0 ? Colors.primary : Colors.textMuted }} className="font-sans">{countInterviewing}</Text>
                <Text style={{ fontSize: 11, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Interviews</Text>
              </View>
              <View style={{ width: 1, height: 24, backgroundColor: '#EBEBEE' }} />
              <View style={{ alignItems: 'center', flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: countOffered > 0 ? Colors.success : Colors.textMuted }} className="font-sans">{countOffered}</Text>
                <Text style={{ fontSize: 11, color: Colors.textMuted, marginTop: 4 }} className="font-sans">Offered</Text>
              </View>
            </View>
          </View>

          {/* Quick Actions */}
          <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#1A1A1A', marginBottom: 12 }} className="font-sans">Quick Actions</Text>
          
          {/* Feature grid — row 1 */}
          <View style={{ flexDirection: 'row', gap: 20, marginBottom: 20 }}>
            <FeatureCard
              title={CARDS[0].title}
              backgroundImage={require('../../../assets/images/opportunities_listing.png')}
              onPress={() => router.push('/opportunities?view=all')}
            />
            <FeatureCard
              title={CARDS[1].title}
              backgroundImage={require('../../../assets/images/expert_listing.png')}
              onPress={() => router.push('/career')}
            />
          </View>

          {/* Feature grid — row 2 */}
          <View style={{ flexDirection: 'row', gap: 20, marginBottom: 20 }}>
            <FeatureCard
              title={CARDS[2].title}
              backgroundImage={require('../../../assets/images/community_networking.png')}
              onPress={() => router.push('/community')}
            />
            <FeatureCard
              title={CARDS[3].title}
              backgroundImage={require('../../../assets/images/career_resources.png')}
              onPress={() => router.push('/career-resources' as any)}
            />
          </View>

        {/* Feature grid, row 3 (half width). The AI assistant is the floating button at the bottom right. */}
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <View style={{ width: cardWidth, height: 121.7 }}>
            <FeatureCard
              title="News"
              backgroundImage={require('../../../assets/images/home_news_bg.png')}
              onPress={() => router.push('/news' as any)}
            />
          </View>
          <View style={{ width: cardWidth, height: 121.7 }}>
            <FeatureCard
              title={'Meet our\npeople'}
              backgroundImage={require('../../../assets/images/our_people.png')}
              onPress={() => router.push('/profile/people' as any)}
            />
          </View>
        </View>
        </ScrollView>
        <FloatingAiButton />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right']}>
        <WelcomeProfileSheet />

      {/* Header */}
      <View
        style={{
          flexDirection: 'row', alignItems: 'center',
          paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
        }}
      >
        <View style={{ width: 40, alignItems: 'flex-start' }}>
          <LogoSVG />
        </View>
        <Text
          style={{
            flex: 1, textAlign: 'center', fontSize: 17,
            fontWeight: '600', color: '#1A1A1A',
          }}
          className="font-sans"
        >
          Home
        </Text>
        <TouchableOpacity
          style={{ width: 40, alignItems: 'flex-end' }}
          onPress={() => router.push('/notifications' as any)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <View>
            <Bell size={24} color={Colors.primary} />
            {unreadNotifications > 0 && (
              <View
                style={{
                  position: 'absolute', top: -2, right: -2,
                  width: 9, height: 9, borderRadius: 4.5,
                  backgroundColor: Colors.errorDot, borderWidth: 1.5, borderColor: '#F7F7F9',
                }}
              />
            )}
          </View>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Search bar */}
        <View
          style={{
            flexDirection: 'row', alignItems: 'center',
            backgroundColor: '#FFFFFF', borderRadius: 15,
            paddingHorizontal: 16, height: 50,
            marginBottom: 16,
          }}
        >
          <Search size={18} color={Colors.textMuted} style={{ marginRight: 10 }} />
          <TextInput accessibilityLabel="Find global opportunities"
            placeholder="Find global opportunities..."
            placeholderTextColor={Colors.textPlaceholder}
            style={{ flex: 1, fontSize: 14, color: '#1A1A1A', outline: 'none' } as any}
            className="font-sans"
          />
        </View>

        <ProfileCompletionCard dismissible />

        {/* Ads banner: the "101 Training Sessions" banner (1280x306, so its box keeps that shape and it is never stretched). */}
        <Image
          source={require('../../../assets/images/ad_banner_project101.jpg')}
          accessibilityLabel="101 Training Sessions: practical skills, real opportunities. Global Opportunity Desk and Project 101."
          resizeMode="cover"
          style={{ width: width - 40, height: ((width - 40) * 306) / 1280, borderRadius: 12, marginBottom: 20 }}
        />

        {/* Feature grid — row 1 */}
        <View style={{ flexDirection: 'row', gap: 20, marginBottom: 20 }}>
          <FeatureCard
            title={CARDS[0].title}
            backgroundImage={require('../../../assets/images/opportunities_listing.png')}
            onPress={() => router.push('/opportunities')}
          />
          <FeatureCard
            title={CARDS[1].title}
            backgroundImage={require('../../../assets/images/expert_listing.png')}
            onPress={() => router.push('/career')}
          />
        </View>

        {/* Feature grid — row 2 */}
        <View style={{ flexDirection: 'row', gap: 20, marginBottom: 20 }}>
          <FeatureCard
            title={CARDS[2].title}
            backgroundImage={require('../../../assets/images/community_networking.png')}
            onPress={() => router.push('/community')}
          />
          <FeatureCard
            title={CARDS[3].title}
            backgroundImage={require('../../../assets/images/career_resources.png')}
            onPress={() => router.push('/career-resources' as any)}
          />
        </View>

        {/* Feature grid, row 3 (half width). The AI assistant is the floating button at the bottom right. */}
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <View style={{ width: cardWidth, height: 121.7 }}>
            <FeatureCard
              title="News"
              backgroundImage={require('../../../assets/images/home_news_bg.png')}
              onPress={() => router.push('/news' as any)}
            />
          </View>
          <View style={{ width: cardWidth, height: 121.7 }}>
            <FeatureCard
              title={'Meet our\npeople'}
              backgroundImage={require('../../../assets/images/our_people.png')}
              onPress={() => router.push('/profile/people' as any)}
            />
          </View>
        </View>
      </ScrollView>
      <FloatingAiButton />
    </SafeAreaView>
  );
}
