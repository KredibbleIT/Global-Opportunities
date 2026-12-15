import React, { useState, useEffect } from 'react';
import { CollapsibleRichText } from '../../components/ui/RichText';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Bookmark, Users, MapPin, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSaved } from '../../lib/useSaved';
import { Colors, FontWeight, FontSize, Radius } from '../../constants/design';
import { useToast } from '../../components/ui/ToastProvider';
import { getOpportunityById, applyForOpportunity } from '../../lib/api';
import { askForCv, lacksCv } from '../../lib/apply-prompt';
import { stepRoute } from '../../lib/profile-prompts';
import { BottomSafeBar } from '../../components/ui/BottomSafeBar';
import { recordView, viewedByLabel } from '../../lib/views';
import { MatchBadge } from '../../components/ui/MatchBadge';

const DEFAULT_RESPONSIBILITIES = [
  "Assist team members in executing key initiatives and workflows.",
  "Participate in cross-functional planning and research sessions.",
  "Collaborate on project documentation, presentations, and tasks.",
  "Iterate and implement recommendations based on supervisor feedback."
];

export default function InternshipDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const [internship, setInternship] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [bookmarked, toggleBookmark] = useSaved(id, 'internships');
  const [expanded, setExpanded] = useState(false);
  const [applied, setApplied] = useState(false);
  const [applying, setApplying] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    let isMounted = true;
    if (!id) return;
    getOpportunityById(id)
      .then((data) => {
        if (!isMounted) return;
        setInternship(data);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Failed to load internship details');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleApply = async () => {
    if (applied || applying || !id) return;
        if (lacksCv()) {
      const choice = await askForCv();
      if (choice === 'cancel') return;
      if (choice === 'add') {
        router.push(stepRoute('cv') as never);
        return;
      }
    }
    setApplying(true);
    try {
      await applyForOpportunity(id, { coverLetter: 'Applied via the Global Opportunity Desk app' });
      setApplied(true);
      showToast(`You have successfully submitted your application for ${internship?.title || 'the internship'}!`);
    } catch (err: any) {
      if (err.status === 409 || err.message?.includes('already applied')) {
        setApplied(true);
        showToast('You have already applied for this opportunity.');
      } else {
        showToast(err.message || 'Application failed. Please try again.');
      }
    } finally {
      setApplying(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center' }} edges={['top', 'left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 14 }} className="font-sans">Loading internship details...</Text>
      </SafeAreaView>
    );
  }

  if (error || !internship) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }} edges={['top', 'left', 'right', 'bottom']}>
        <Text style={{ fontSize: 16, color: Colors.textHeading, fontWeight: '600', marginBottom: 8 }} className="font-sans">
          {error || 'Internship not found'}
        </Text>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/internships')}
          style={{ marginTop: 16, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: Colors.primary, borderRadius: 8 }}
        >
          <Text style={{ color: Colors.white, fontWeight: '600' }} className="font-sans">Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const initial = (internship.company || 'I').charAt(0).toUpperCase();
  const logoColor = internship.logoColor || '#34D399';
  const responsibilities = Array.isArray(internship.requirements) && internship.requirements.length > 0 
    ? internship.requirements 
    : DEFAULT_RESPONSIBILITIES;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right', 'bottom']}>
      {/* Navigation Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities')}
          style={styles.circleHeaderButton}
        >
          <ChevronLeft size={20} color={Colors.textHeading} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <TouchableOpacity
          onPress={toggleBookmark}
          style={[styles.circleHeaderButton, bookmarked && styles.bookmarkActive]}
        >
          <Bookmark
            size={20}
            color={bookmarked ? Colors.white : Colors.textMuted}
            fill={bookmarked ? Colors.white : 'transparent'}
          />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Company Logo Header Section (Centered) */}
        <View style={styles.logoHeaderContainer}>
          <View
            style={[styles.logoCircle, { backgroundColor: logoColor }]}
          >
            <Text style={styles.logoText}>{initial}</Text>
          </View>
          <Text style={styles.companyName} className="font-sans">
            {internship.company || 'Company'}
          </Text>
          <Text style={styles.internshipTitle} className="font-sans">
            {internship.title}
          </Text>
          <Text style={styles.internshipLocation} className="font-sans">
            {internship.location || 'Remote'}
          </Text>
        </View>

        {/* Title Meta Card */}
        <View style={styles.metaCard}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={styles.metaLabel} className="font-sans">Program Type</Text>
            <Text style={styles.metaValue} className="font-sans">{internship.salary || 'Internship'}</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText} className="font-sans">
              Active
            </Text>
          </View>
        </View>

        {/* Panel 1: Overview (Collapsible) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle} className="font-sans">
            About the internship
          </Text>
          <CollapsibleRichText text={internship.description || 'No description provided.'} expanded={expanded} collapsedLines={4} textStyle={styles.bodyText} />
          {internship.description && internship.description.length > 150 && (
            <TouchableOpacity
              style={styles.readMoreButton}
              onPress={() => setExpanded(!expanded)}
            >
              <Text style={styles.readMoreText} className="font-sans">
                {expanded ? 'Read less' : 'Read more'}
              </Text>
              {expanded ? <ChevronUp size={14} color={Colors.primary} /> : <ChevronDown size={14} color={Colors.primary} />}
            </TouchableOpacity>
          )}
        </View>

        {/* Panel 2: Good to know */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle} className="font-sans">
            Good to know
          </Text>
          <MatchBadge id={internship.id} row style={{ marginBottom: 10 }} />
          <View style={[styles.infoRow, { marginTop: 10 }]}>
            <Users size={16} color={Colors.textMuted} style={{ marginRight: 8 }} />
            <Text style={styles.infoText} className="font-sans">
              {viewedByLabel((internship as { viewersCount?: number }).viewersCount)}
            </Text>
          </View>
          <View style={[styles.infoRow, { marginTop: 10 }]}>
            <MapPin size={16} color={Colors.textMuted} style={{ marginRight: 8 }} />
            <Text style={styles.infoText} className="font-sans">
              {internship.location || 'Remote'}
            </Text>
          </View>
        </View>

        {/* Panel 3: Key Responsibilities */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle} className="font-sans">
            Responsibilities & Requirements
          </Text>
          {responsibilities.map((resp: string, idx: number) => (
            <View key={idx} style={styles.bulletRow}>
              <Text style={styles.bulletSymbol}>•</Text>
              <Text style={styles.bulletText} className="font-sans">
                {resp}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Sticky Footer Apply CTA */}
      <BottomSafeBar style={styles.footer}>
        <TouchableOpacity
          onPress={handleApply}
          style={[styles.applyButton, (applied || applying) && styles.applyButtonInactive]}
          disabled={applied || applying}
          activeOpacity={0.7}
        >
          <Text style={[styles.applyButtonText, (applied || applying) && styles.applyButtonTextInactive]} className="font-sans">
            {applying ? 'Submitting...' : applied ? 'Applied' : 'Send application'}
          </Text>
        </TouchableOpacity>
      </BottomSafeBar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgScreen,
  },
  circleHeaderButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.borderDefault,
    backgroundColor: Colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookmarkActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  logoHeaderContainer: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
    paddingHorizontal: 20,
  },
  logoCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: 'bold',
  },
  companyName: {
    fontSize: 12,
    fontWeight: FontWeight.medium,
    color: Colors.textMuted,
    marginBottom: 4,
  },
  internshipTitle: {
    fontSize: 18,
    fontWeight: FontWeight.bold,
    color: Colors.textHeading,
    textAlign: 'center',
    marginBottom: 6,
    paddingHorizontal: 16,
  },
  internshipLocation: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  metaCard: {
    backgroundColor: Colors.white,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDefault,
  },
  metaLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: FontWeight.medium,
    color: Colors.textHeading,
  },
  badge: {
    backgroundColor: Colors.primaryChip,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeText: {
    color: Colors.primary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.medium,
  },
  section: {
    backgroundColor: Colors.white,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDefault,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: FontWeight.semibold,
    color: Colors.textHeading,
    marginBottom: 8,
  },
  bodyText: {
    fontSize: 13,
    color: Colors.textMuted,
    lineHeight: 18,
  },
  readMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  readMoreText: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: FontWeight.medium,
    marginRight: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoText: {
    fontSize: 13,
    color: Colors.textBody,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  bulletSymbol: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginRight: 8,
    marginTop: -2,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.white,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDefault,
  },
  applyButton: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyButtonText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: 'bold',
  },
  applyButtonInactive: {
    backgroundColor: Colors.borderDefault,
  },
  applyButtonTextInactive: {
    color: Colors.textMuted,
  },
});
