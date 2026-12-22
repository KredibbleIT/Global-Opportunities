import { useEffect, useState } from 'react';
import { hasRichMarks } from '../../../lib/rich-text';
import { RichText } from '../../../components/ui/RichText';
import { View, Text, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarClock, MapPin, Wallet, Timer, Laptop, Layers, Tag, BadgeCheck } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors } from '../../../constants/design';
import { getOpportunityCategory } from '../../../constants/opportunityCategories';
import { applyForOpportunity, getOpportunityById } from '../../../lib/api';
import { applicationBody, asksForReferralCode } from '../../../lib/referral';
import { stepRoute } from '../../../lib/profile-prompts';
import { useToast } from '../../../components/ui/ToastProvider';
import { applyUrlOf, deadlineBadge, formatDeadline, formatLabel, fundingOf, isClosed, offersInAppApply, orgOf, placeOf, toLines, type Listing } from '../../../lib/opportunityListing';
import { ApplyInAppSheet } from '../../../components/opportunities/ApplyInAppSheet';
import { recordView, viewedByLabel } from '../../../lib/views';
import { OpportunityDetail, DetailSection, InfoRow } from '../../../components/opportunities/OpportunityDetail';
import { pictureOf } from '../../../components/opportunities/OpportunityCard';

// One listing of a category without a screen of its own (volunteering, scholarships, fellowships, training, mentorship): the organisation, the key
// facts, the description, who can apply and what it offers, and Apply. "Apply on the website" opens the listing's own application link;
// "Apply in the app" opens a sheet that sends the person's profile, CV and an optional note to the Desk. A listing without a link only has the
// in-app application; a listing with one has both when staff turned on in-app applications for it. When the listing asks for an
// ambassador's referral code (GOD-T105), the sheet takes it and it goes with the application, so the ambassador is credited.

function Section({ title, lines, text }: { title: string; lines: string[]; text?: unknown }) {
  if (lines.length === 0) return null;
  // Text that uses formatting (a heading, a list, bold, a link) is shown formatted; plain text keeps its lines as bullets, as it always did.
  if (typeof text === 'string' && hasRichMarks(text)) {
    return (
      <DetailSection title={title}>
        <RichText text={text} textStyle={{ fontSize: 13, lineHeight: 20, color: Colors.textMuted }} />
      </DetailSection>
    );
  }
  return (
    <DetailSection title={title}>
      {lines.map((line, index) => (
        <View key={index} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          {lines.length > 1 && <Text style={{ fontSize: 13, lineHeight: 20, color: Colors.primary }}>•</Text>}
          <Text style={{ flex: 1, fontSize: 13, lineHeight: 20, color: Colors.textMuted }} className="font-sans">{line}</Text>
        </View>
      ))}
    </DetailSection>
  );
}

const TYPE_LABELS: Record<string, string> = { volunteering: 'Volunteering', volunteer: 'Volunteering', scholarships: 'Scholarship', scholarship: 'Scholarship', fellowships: 'Programme', fellowship: 'Programme', training: 'Training', mentorship: 'Mentorship' };

export default function OpportunityListingScreen() {
  const router = useRouter();
  const { id, key } = useLocalSearchParams<{ id: string; key?: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const category = getOpportunityCategory(key);
  const { showToast } = useToast();
  const [item, setItem] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    getOpportunityById(String(id))
      .then((data) => { if (active) setItem(data as Listing); })
      .catch((err) => { if (active) setError(err?.message || 'Could not load this listing'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities' as any));

  const openWebsite = () => {
    const url = item ? applyUrlOf(item) : null;
    if (!url) return;
    Linking.openURL(url).catch(() => showToast('Could not open the application link.'));
  };

  const openSheet = () => {
    if (!item || applying || applied) return;
    setSheetOpen(true);
  };

  const addCv = () => {
    setSheetOpen(false);
    router.push(stepRoute('cv') as never);
  };

  const sendApplication = async (note: string, referralCode: string) => {
    if (!item || applying || applied) return;
    setApplying(true);
    try {
      await applyForOpportunity(String(id), applicationBody(note, asksForReferralCode(item) ? referralCode : ''));
      setApplied(true);
      setSheetOpen(false);
      showToast(`Your application to ${item.title} was sent.`);
    } catch (err: any) {
      if (err?.status === 409 || err?.message?.includes('already applied')) {
        setApplied(true);
        setSheetOpen(false);
        showToast('You have already applied for this opportunity.');
      } else if (err?.message?.includes('Invalid referral code')) {
        showToast('That referral code was not found. Check it with the ambassador, or clear it to apply without one.');
      } else {
        showToast(err?.message || 'Application failed. Please try again.');
      }
    } finally {
      setApplying(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </SafeAreaView>
    );
  }

  if (error || !item) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: Colors.textHeading, fontSize: 16, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' }} className="font-sans">
          {error || 'Listing not found'}
        </Text>
        <TouchableOpacity onPress={goBack} style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.primary, borderRadius: 8, marginTop: 12 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: 'bold' }} className="font-sans">Go back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const org = orgOf(item);
  const badge = deadlineBadge(item);
  const closed = isClosed(item);
  const deadline = formatDeadline(item);
  const place = placeOf(item);
  const format = formatLabel(item);
  const external = !!applyUrlOf(item);
  const inApp = offersInAppApply(item);
  const funding = fundingOf(item);

  const websiteButton = { label: 'Apply on the website', onPress: openWebsite, testID: 'apply-website', hint: "Opens the organisation's own application page" };
  const appButton = {
    label: applied ? 'Applied in the app' : external ? 'Apply in the app' : 'Apply now',
    onPress: openSheet,
    disabled: applying || applied,
    testID: 'apply-in-app',
    hint: 'Sends your profile and CV to the Global Opportunity Desk',
  };
  const buttons = closed
    ? { cta: { label: 'Applications closed', onPress: () => {}, disabled: true } }
    : external && inApp ? { cta: websiteButton, secondaryCta: appButton }
    : external ? { cta: websiteButton }
    : inApp ? { cta: appButton }
    : {};

  return (
    <>
      <OpportunityDetail
        id={String(item.id)}
        savedType="jobs"
        title={String(item.title ?? '')}
        organization={org}
        typeLabel={TYPE_LABELS[String(item.type)] ?? category?.title ?? 'Programme'}
        imageUrl={pictureOf(item)}
        facts={[place || '']}
        status={badge}
        viewedBy={viewedByLabel(item.viewersCount)}
        {...buttons}
      >
        <DetailSection title="Good to know">
          <InfoRow icon={CalendarClock} label="Deadline" value={deadline} />
          <InfoRow icon={MapPin} label="Location" value={place} />
          <InfoRow icon={Laptop} label="Format" value={format} />
          <InfoRow icon={Wallet} label="Cost or funding" value={funding} />
          <InfoRow icon={Wallet} label="Cost details" value={item.costLabel && item.fundingType ? String(item.costLabel) : ''} />
          <InfoRow icon={Timer} label="Duration" value={item.durationLabel ? String(item.durationLabel) : ''} />
          <InfoRow icon={Layers} label="Level" value={item.level ? String(item.level) : ''} />
          <InfoRow icon={Tag} label="Focus" value={item.focusArea ? String(item.focusArea) : ''} />
          <InfoRow icon={BadgeCheck} label="Certificate" value={item.certificateOffered ? 'Offered' : ''} />
        </DetailSection>

        <Section title="About" lines={toLines(item.description)} text={item.description} />
        <Section title="Who can apply" lines={toLines(item.eligibility)} text={item.eligibility} />
        <Section title="What it offers" lines={toLines(item.benefits)} text={item.benefits} />
      </OpportunityDetail>

      <ApplyInAppSheet
        visible={sheetOpen}
        title={String(item.title ?? '')}
        organisation={org || undefined}
        asksForReferralCode={asksForReferralCode(item)}
        sending={applying}
        onClose={() => setSheetOpen(false)}
        onAddCv={addCv}
        onSend={sendApplication}
      />
    </>
  );
}
