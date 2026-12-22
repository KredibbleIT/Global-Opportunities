import { useState } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { Check, ExternalLink, Send } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Colors } from '../../constants/design';
import { applyForOpportunity } from '../../lib/api';
import { applyUrlOf, isClosed, offersInAppApply, orgOf, type Listing } from '../../lib/opportunityListing';
import { stepRoute } from '../../lib/profile-prompts';
import { applicationBody, asksForReferralCode } from '../../lib/referral';
import { useToast } from '../ui/ToastProvider';
import { ApplyInAppSheet } from './ApplyInAppSheet';

const BUTTON = { height: 52, borderRadius: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' } as const;

type ApplyActionsProps = {
  /** A listing posted from the dashboard. */
  item: Listing;
  /** What the button that opens the listing's own link says. */
  websiteLabel?: string;
  /** Set when applying is over for another reason than the deadline, such as an event whose day has passed. */
  closed?: boolean;
};

/**
 * The buttons at the bottom of a listing. The first opens the listing's own link; "Apply in the app" opens a sheet that sends the person's
 * profile, CV and an optional note to the Desk. A listing without a link only has the in-app application; a listing with one has both when
 * staff turned on in-app applications for it. When the listing asks for an ambassador's referral code (GOD-T105), the sheet takes it and it
 * goes with the application, so the ambassador is credited.
 */
export function ApplyActions({ item, websiteLabel = 'Apply on the website', closed = false }: ApplyActionsProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const url = applyUrlOf(item);

  if (closed || isClosed(item)) {
    return (
      <View style={[BUTTON, { backgroundColor: Colors.divider }]}>
        <Text style={{ color: Colors.textMuted, fontSize: 15, fontWeight: '700' }} className="font-sans">Applications closed</Text>
      </View>
    );
  }

  const openWebsite = () => {
    if (!url) return;
    Linking.openURL(url).catch(() => showToast('Could not open the application link.'));
  };

  const addCv = () => {
    setSheetOpen(false);
    router.push(stepRoute('cv') as never);
  };

  const sendApplication = async (note: string, referralCode: string) => {
    if (applying || applied) return;
    setApplying(true);
    try {
      await applyForOpportunity(String(item.id), applicationBody(note, asksForReferralCode(item) ? referralCode : ''));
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

  // With a website button above it, the in-app button is the secondary choice (white, outlined); alone it is the main button.
  const inAppColor = applied ? Colors.textMuted : url ? Colors.primary : Colors.white;
  const inAppStyle = url
    ? { backgroundColor: applied ? '#F3F4F8' : '#FFFFFF', borderWidth: 1.5, borderColor: applied ? '#E5E6F2' : Colors.primary }
    : { backgroundColor: applied ? Colors.divider : Colors.primary };

  return (
    <View style={{ gap: 10 }}>
      {url && (
        <TouchableOpacity
          onPress={openWebsite}
          accessibilityRole="link"
          accessibilityHint="Opens the organisation's own page"
          testID="apply-website"
          style={[BUTTON, { backgroundColor: Colors.primary }]}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }} className="font-sans">{websiteLabel}</Text>
          <ExternalLink size={16} color="#FFFFFF" />
        </TouchableOpacity>
      )}
      {offersInAppApply(item) && (
        <TouchableOpacity
          onPress={() => setSheetOpen(true)}
          disabled={applying || applied}
          accessibilityRole="button"
          accessibilityState={{ disabled: applying || applied }}
          accessibilityHint="Sends your profile and CV to the Global Opportunity Desk"
          testID="apply-in-app"
          style={[BUTTON, inAppStyle]}
        >
          {applied ? <Check size={16} color={inAppColor} /> : <Send size={16} color={inAppColor} />}
          <Text style={{ color: inAppColor, fontSize: 15, fontWeight: '700' }} className="font-sans">
            {applied ? 'Applied in the app' : url ? 'Apply in the app' : 'Apply now'}
          </Text>
        </TouchableOpacity>
      )}
      <ApplyInAppSheet
        visible={sheetOpen}
        title={String(item.title ?? '')}
        organisation={orgOf(item) || undefined}
        asksForReferralCode={asksForReferralCode(item)}
        sending={applying}
        onClose={() => setSheetOpen(false)}
        onAddCv={addCv}
        onSend={sendApplication}
      />
    </View>
  );
}
