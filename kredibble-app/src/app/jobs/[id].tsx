import React, { useState, useEffect } from 'react';
import { OpportunityDetail, DetailSection, OverviewSection, InfoRow } from '../../components/opportunities/OpportunityDetail';
import { pictureOf } from '../../components/opportunities/OpportunityCard';
import { deadlineBadge, formatDeadline } from '../../lib/opportunityListing';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Users, MapPin, Briefcase, Coins, Calendar } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { getOpportunityById, applyForOpportunity } from '../../lib/api';
import { askForCv, lacksCv } from '../../lib/apply-prompt';
import { stepRoute } from '../../lib/profile-prompts';
import { Colors } from '../../constants/design';
import { useToast } from '../../components/ui/ToastProvider';
import { recordView, viewedByLabel } from '../../lib/views';

export default function JobDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const [job, setJob] = useState<any>(null);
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
        setJob(data);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Failed to load job details');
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
      showToast(`You have successfully applied for the ${job?.title || 'role'} at ${job?.company || 'Company'}!`);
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
        <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 14 }} className="font-sans">Loading job details...</Text>
      </SafeAreaView>
    );
  }

  if (error || !job) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' }} edges={['top', 'left', 'right', 'bottom']}>
        <Text style={{ color: Colors.textHeading, fontSize: 16, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' }} className="font-sans">
          {error || 'Job not found'}
        </Text>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities')}
          style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.primary, borderRadius: 8, marginTop: 12 }}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: 'bold' }} className="font-sans">Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const fullDescription = job.description?.trim() || 'No job description provided.';
  const requirementsList: string[] = Array.isArray(job.requirements)
    ? job.requirements
    : typeof job.requirements === 'string' && job.requirements.trim()
    ? job.requirements.split('\n').map((s: string) => s.trim().replace(/^[•\-*]\s*/, '')).filter(Boolean)
    : [];
  const levels: string[] = Array.isArray(job.experienceLevels) ? job.experienceLevels : [];
  const kind = job.workType || job.employmentType || job.jobType || '';
  const badge = deadlineBadge(job);
  const deadlineText = formatDeadline(job);
  const isInternship = String(job.type).startsWith('internship');

  return (
    <OpportunityDetail
      id={String(job.id)}
      savedType={isInternship ? 'internships' : 'jobs'}
      title={job.title}
      organization={job.company}
      typeLabel={isInternship ? 'Internship' : 'Job'}
      imageUrl={pictureOf(job)}
      facts={[[job.location, kind].filter(Boolean).join(' · '), job.salary ? `Salary: ${job.salary}` : ''].filter(Boolean)}
      status={deadlineText ? badge : null}
      viewedBy={viewedByLabel(job.viewersCount)}
      cta={{ label: applying ? 'Applying…' : applied ? 'Applied' : 'Apply now', onPress: handleApply, disabled: applied || applying }}
    >
      <OverviewSection text={fullDescription} />

      <DetailSection title="Good to know">
        <InfoRow icon={MapPin} label="Location" value={job.location} />
        <InfoRow icon={Briefcase} label="Type" value={kind} />
        <InfoRow icon={Coins} label="Salary" value={job.salary} />
        <InfoRow icon={Users} label="Experience" value={levels.join(', ')} />
        <InfoRow icon={Calendar} label="Apply by" value={deadlineText} />
      </DetailSection>

      {requirementsList.length > 0 && (
        <DetailSection title="Role & responsibilities">
          {requirementsList.map((resp, idx) => (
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
