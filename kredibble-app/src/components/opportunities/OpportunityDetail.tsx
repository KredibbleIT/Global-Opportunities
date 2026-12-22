import { useState, type ComponentType, type ReactNode } from 'react';
import { Image, ScrollView, Share, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bookmark, ChevronDown, ChevronLeft, ChevronUp, Share2 } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Colors } from '../../constants/design';
import { useSaved } from '../../lib/useSaved';
import { BottomSafeBar } from '../ui/BottomSafeBar';
import { CollapsibleRichText } from '../ui/RichText';
import { MatchBadge } from '../ui/MatchBadge';
import type { BadgeTone } from './OpportunityCard';
import { ShareButton } from './ShareButton';
import type { Listing } from '../../lib/opportunityListing';

/** The hero banner on every detail page is this tall. */
const HERO_HEIGHT = 220;

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  soon: { bg: '#FEF3C7', fg: '#B45309' },
  open: { bg: '#DCFCE7', fg: '#15803D' },
  closed: { bg: '#FEE2E2', fg: '#DC2626' },
  none: { bg: '#EEF0F6', fg: '#6B7280' },
};

export type DetailButton = { label: string; onPress: () => void; disabled?: boolean; testID?: string; hint?: string };

export type OpportunityDetailProps = {
  id: string;
  savedType: 'jobs' | 'internships' | 'events' | 'grants';
  title: string;
  organization?: string;
  typeLabel: string;
  imageUrl?: string | null;
  facts?: string[];
  status?: { text: string; tone: BadgeTone } | null;
  viewedBy?: string;
  /** Text for the share sheet. */
  shareText?: string;
  /** The one button pinned at the bottom. Leave out to show none. */
  cta?: DetailButton | null;
  /** A second, outlined button under the main one (for example "Apply in the app" under "Apply on the website"). */
  secondaryCta?: DetailButton | null;
  /** A listing from the dashboard: its share button makes a link on the server (an ambassador's carries their referral code). Without it the share sheet gets plain text. */
  shareItem?: Listing;
  /** Your own bottom buttons (for example the website and in-app apply buttons). Used instead of cta. */
  footer?: ReactNode;
  /** True when the footer holds two buttons, so the page leaves room for both. */
  footerTall?: boolean;
  /** Where "back" goes when there is nothing to go back to. */
  fallbackRoute?: string;
  children: ReactNode;
};

/** The one page every kind of opportunity opens: hero banner with back, bookmark and share on it, the title block, your sections, one bottom button. */
export function OpportunityDetail({ id, savedType, title, organization, typeLabel, imageUrl, facts = [], status, viewedBy, shareText, shareItem, footer, footerTall, cta, secondaryCta, fallbackRoute = '/(tabs)/opportunities', children }: OpportunityDetailProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [saved, toggleSave] = useSaved(id, savedType);
  const letter = (organization || title || '?').trim().charAt(0).toUpperCase();
  const tone = status ? TONES[status.tone] : null;
  const top = insets.top > 0 ? insets.top + 8 : 16;
  const circle = { width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center' } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['left', 'right', 'bottom']}>
      <View style={{ position: 'absolute', top, left: 20, right: 20, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace(fallbackRoute as never))} style={circle}>
          <ChevronLeft size={20} color={Colors.textHeading} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        {shareItem ? (
          <ShareButton item={shareItem} style={circle} />
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Share"
            onPress={() => { Share.share({ message: shareText || [title, organization].filter(Boolean).join(' · ') }).catch(() => {}); }}
            style={circle}
          >
            <Share2 size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved' : 'Save opportunity'}
          onPress={toggleSave}
          style={[circle, saved ? { backgroundColor: Colors.primary } : null]}
        >
          <Bookmark size={20} color={saved ? '#FFFFFF' : Colors.textMuted} fill={saved ? '#FFFFFF' : 'transparent'} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: footer ? (footerTall ? 170 : 110) : cta ? (secondaryCta ? 170 : 110) : 32 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: HERO_HEIGHT, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
          ) : (
            <>
              <Text style={{ color: '#FFFFFF', fontSize: 64, fontWeight: 'bold' }} className="font-heading">{letter}</Text>
              <View style={{ position: 'absolute', left: 20, bottom: 14, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 4 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 }} className="font-sans">{typeLabel.toUpperCase()}</Text>
              </View>
            </>
          )}
        </View>

        <View style={{ backgroundColor: Colors.white, padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.borderDefault }}>
          <Text style={{ fontSize: 18, lineHeight: 24, color: Colors.textHeading }} className="font-heading font-semibold">{title}</Text>
          {!!organization && <Text style={{ fontSize: 13, color: Colors.textMuted, marginTop: 4 }} className="font-sans">{organization}</Text>}
          {facts.filter(Boolean).map((fact) => (
            <Text key={fact} style={{ fontSize: 13, color: Colors.textMuted, marginTop: 3 }} className="font-sans">{fact}</Text>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {status && tone && (
              <View style={{ backgroundColor: tone.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ fontSize: 12, color: tone.fg, fontWeight: '600' }} className="font-sans">{status.text}</Text>
              </View>
            )}
            {!!viewedBy && <Text style={{ fontSize: 12, color: Colors.textMuted }} className="font-sans">{viewedBy}</Text>}
            <MatchBadge id={id} />
          </View>
        </View>

        {children}
      </ScrollView>

      {footer && (
        <BottomSafeBar style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: Colors.white, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1, borderTopColor: Colors.borderDefault }}>
          {footer}
        </BottomSafeBar>
      )}
      {!footer && cta && (
        <BottomSafeBar style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: Colors.white, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1, borderTopColor: Colors.borderDefault, gap: 10 }}>
          <TouchableOpacity
            onPress={cta.onPress}
            disabled={cta.disabled}
            testID={cta.testID}
            accessibilityRole="button"
            accessibilityHint={cta.hint}
            style={{ backgroundColor: cta.disabled ? Colors.primary10 : Colors.primary, borderRadius: 8, height: 48, justifyContent: 'center', alignItems: 'center' }}
          >
            <Text style={{ color: cta.disabled ? Colors.primary : Colors.white, fontSize: 15, fontWeight: '700' }} className="font-sans">{cta.label}</Text>
          </TouchableOpacity>
          {secondaryCta && (
            <TouchableOpacity
              onPress={secondaryCta.onPress}
              disabled={secondaryCta.disabled}
              testID={secondaryCta.testID}
              accessibilityRole="button"
              accessibilityHint={secondaryCta.hint}
              style={{ borderRadius: 8, height: 48, justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: secondaryCta.disabled ? '#E5E6F2' : Colors.primary, backgroundColor: Colors.white }}
            >
              <Text style={{ color: secondaryCta.disabled ? Colors.textMuted : Colors.primary, fontSize: 15, fontWeight: '700' }} className="font-sans">{secondaryCta.label}</Text>
            </TouchableOpacity>
          )}
        </BottomSafeBar>
      )}
    </SafeAreaView>
  );
}

/** A white panel with a heading. Renders nothing when it has no children to show. */
export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ backgroundColor: Colors.white, paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: Colors.borderDefault }}>
      <Text style={{ fontSize: 13, color: Colors.textHeading, marginBottom: 8 }} className="font-sans font-semibold">{title}</Text>
      {children}
    </View>
  );
}

/** The description, folded to three lines with a Read more / Read less toggle. */
export function OverviewSection({ title = 'Overview', text }: { title?: string; text?: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!text?.trim()) return null;
  return (
    <DetailSection title={title}>
      <CollapsibleRichText text={text} expanded={expanded} collapsedLines={3} textStyle={{ fontSize: 13, color: Colors.textMuted, lineHeight: 18 }} />
      <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }} onPress={() => setExpanded(!expanded)}>
        <Text style={{ fontSize: 13, color: Colors.primary, marginRight: 4 }} className="font-sans font-medium">{expanded ? 'Read less' : 'Read more'}</Text>
        {expanded ? <ChevronUp size={14} color={Colors.primary} /> : <ChevronDown size={14} color={Colors.primary} />}
      </TouchableOpacity>
    </DetailSection>
  );
}

/** A labelled fact with an icon. Nothing is drawn when there is no value, so a page never shows "N/A" or an empty block. */
export function InfoRow({ icon: Icon, label, value, onPress }: { icon: ComponentType<{ size?: number; color?: string }>; label?: string; value?: string | null; onPress?: () => void }) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const Body = onPress ? TouchableOpacity : View;
  return (
    <Body onPress={onPress} accessibilityRole={onPress ? 'link' : undefined} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 }}>
      <View style={{ marginRight: 10, marginTop: 1 }}><Icon size={16} color={onPress ? Colors.primary : Colors.textMuted} /></View>
      <View style={{ flex: 1 }}>
        {!!label && <Text style={{ fontSize: 11, color: Colors.textMuted }} className="font-sans">{label}</Text>}
        <Text style={{ fontSize: 13, color: onPress ? Colors.primary : Colors.textBody, textDecorationLine: onPress ? 'underline' : 'none' }} className="font-sans">{text}</Text>
      </View>
    </Body>
  );
}
