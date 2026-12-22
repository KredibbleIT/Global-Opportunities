import React, { useState, useEffect } from 'react';
import { OpportunityDetail, DetailSection, OverviewSection, InfoRow } from '../../components/opportunities/OpportunityDetail';
import { pictureOf } from '../../components/opportunities/OpportunityCard';
import { deadlineBadge, formatDeadline } from '../../lib/opportunityListing';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Users, MapPin, Briefcase, Coins, Calendar } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors } from '../../constants/design';
import { useToast } from '../../components/ui/ToastProvider';
import { getOpportunityById, applyForOpportunity } from '../../lib/api';
import { askForCv, lacksCv } from '../../lib/apply-prompt';
import { stepRoute } from '../../lib/profile-prompts';
import { recordView, viewedByLabel } from '../../lib/views';

export default function InternshipDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const [internship, setInternship] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const responsibilities: string[] = Array.isArray(internship.requirements)
    ? internship.requirements
    : typeof internship.requirements === 'string' && internship.requirements.trim()
    ? internship.requirements.split('\n').map((r: string) => r.trim().replace(/^[•\-*]\s*/, '')).filter(Boolean)
    : [];
  const kind = internship.workType || internship.employmentType || '';
  const levels: string[] = Array.isArray(internship.experienceLevels) ? internship.experienceLevels : [];
  const deadlineText = formatDeadline(internship);

  return (
    <OpportunityDetail
      id={String(internship.id)}
      savedType="internships"
      title={internship.title}
      organization={internship.company}
      typeLabel="Internship"
      imageUrl={pictureOf(internship)}
      facts={[[internship.location, kind].filter(Boolean).join(' · ')].filter(Boolean)}
      status={deadlineText ? deadlineBadge(internship) : null}
      viewedBy={viewedByLabel(internship.viewersCount)}
      fallbackRoute="/internships"
      cta={{ label: applying ? 'Applying…' : applied ? 'Applied' : 'Apply now', onPress: handleApply, disabled: applied || applying }}
    >
      <OverviewSection title="About the internship" text={internship.description || 'No description provided.'} />

      <DetailSection title="Good to know">
        <InfoRow icon={MapPin} label="Location" value={internship.location} />
        <InfoRow icon={Briefcase} label="Type" value={kind} />
        <InfoRow icon={Coins} label="Stipend" value={internship.salary} />
        <InfoRow icon={Users} label="Experience" value={levels.join(', ')} />
        <InfoRow icon={Calendar} label="Apply by" value={deadlineText} />
      </DetailSection>

      {responsibilities.length > 0 && (
        <DetailSection title="Role & responsibilities">
          {responsibilities.map((resp, idx) => (
            <View key={idx} style={{ flexDirection: 'row', marginBottom: 6 }}>
              <Text style={{ color: Colors.textMuted, marginRight: 8 }}>•</Text>
              <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: Colors.textMuted }} className="font-sans">{resp}</Text>
            </View>
          ))}
        </DetailSection>
      )}
    </OpportunityDetail>
  );
}
