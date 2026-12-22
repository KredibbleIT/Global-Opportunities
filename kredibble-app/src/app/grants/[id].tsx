import React, { useState, useEffect } from 'react';
import { OpportunityDetail, DetailSection, OverviewSection, InfoRow } from '../../components/opportunities/OpportunityDetail';
import { pictureOf } from '../../components/opportunities/OpportunityCard';
import { ApplyActions } from '../../components/opportunities/ApplyActions';
import { deadlineBadge, fundingOf, grantDeadlineLabel, hasEndedStatus, hasTwoApplyButtons, isGrantEnded, orgOf, usesOlderForm, type Listing } from '../../lib/opportunityListing';
import { Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Calendar, Coins, Globe, Briefcase, Award, MapPin } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors } from '../../constants/design';
import { getGrantById, Grant } from '../../lib/api';
import { recordView, viewedByLabel } from '../../lib/views';

export default function GrantDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);


  useEffect(() => {
    let isMounted = true;
    if (!id) return;
    getGrantById(id)
      .then((data) => {
        if (!isMounted) return;
        setGrant(data);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Failed to load grant details');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleApply = () => {
    if (grant) {
      router.push({ pathname: '/grants/apply', params: { id: grant.id } });
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center' }} edges={['top', 'left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 14 }} className="font-sans">Loading grant details...</Text>
      </SafeAreaView>
    );
  }

  if (error || !grant) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }} edges={['top', 'left', 'right', 'bottom']}>
        <Text style={{ fontSize: 16, color: Colors.textHeading, fontWeight: '600', marginBottom: 8 }} className="font-sans">
          {error || 'Grant not found'}
        </Text>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/grants')}
          style={{ marginTop: 16, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: Colors.primary, borderRadius: 8 }}
        >
          <Text style={{ color: Colors.white, fontWeight: '600' }} className="font-sans">Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const item = grant as unknown as Listing;
  const badge = hasEndedStatus(item) || isGrantEnded(item) ? { text: 'Ended', tone: 'closed' as const } : deadlineBadge(item);
  const deadlineText = grantDeadlineLabel(item);
  const budget = item.budget || item.grantBudgetRange || fundingOf(item);
  const organisation = grant.org || orgOf(item);
  const agency = item.fundingAgency || item.grantFundingAgency || organisation;
  const country = item.location || item.grantCountry || item.country;

  return (
    <OpportunityDetail
      id={String(grant.id)}
      savedType="grants"
      title={grant.title}
      organization={organisation}
      typeLabel="Funding"
      imageUrl={pictureOf(item)}
      facts={[budget ? `Funding: ${budget}` : '']}
      status={badge}
      viewedBy={viewedByLabel(item.viewersCount)}
      fallbackRoute="/grants"
      shareItem={item}
      footerTall={hasTwoApplyButtons(item)}
      footer={
        usesOlderForm(item) ? (
          <TouchableOpacity
            onPress={handleApply}
            disabled={badge.tone === 'closed'}
            accessibilityRole="button"
            style={{ backgroundColor: badge.tone === 'closed' ? Colors.primary10 : Colors.primary, borderRadius: 14, height: 52, justifyContent: 'center', alignItems: 'center' }}
          >
            <Text style={{ color: badge.tone === 'closed' ? Colors.primary : Colors.white, fontSize: 15, fontWeight: '700' }} className="font-sans">
              {badge.tone === 'closed' ? 'Applications closed' : 'Apply for funding'}
            </Text>
          </TouchableOpacity>
        ) : (
          <ApplyActions item={item} />
        )
      }
    >
      <OverviewSection text={grant.description || 'No description provided.'} />

      <DetailSection title="Good to know">
        <InfoRow icon={Coins} label="Budget" value={budget} />
        <InfoRow icon={Calendar} label="Deadline" value={deadlineText} />
        <InfoRow icon={Briefcase} label="Sector" value={item.sector || item.grantSector} />
        <InfoRow icon={Globe} label="Languages" value={item.languages} />
      </DetailSection>

      <DetailSection title="Detailed specifications">
        <InfoRow icon={MapPin} label="Eligible countries" value={country} />
        <InfoRow icon={Award} label="Funding agency" value={agency} />
        <InfoRow icon={Coins} label="Award ceiling" value={item.awardCeiling} />
        <InfoRow icon={Coins} label="Award floor" value={item.awardFloor} />
        <InfoRow icon={Globe} label="Eligible applicants" value={item.eligibleApplicants || item.grantApplicantType} />
        <InfoRow icon={Calendar} label="Date posted" value={item.datePosted ? new Date(item.datePosted).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''} />
      </DetailSection>
    </OpportunityDetail>
  );
}
