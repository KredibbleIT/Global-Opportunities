import { useEffect, useState } from 'react';
import { hasRichMarks } from '../../../lib/rich-text';
import { RichText } from '../../../components/ui/RichText';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, CalendarClock, MapPin, Wallet, Timer, Laptop, Layers, Tag, BadgeCheck, Bookmark } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Radius } from '../../../constants/design';
import { getOpportunityCategory } from '../../../constants/opportunityCategories';
import { getOpportunityById } from '../../../lib/api';
import { useSaved } from '../../../lib/useSaved';
import { deadlineBadge, formatDeadline, formatLabel, fundingOf, isClosed, orgOf, placeOf, toLines, type Listing } from '../../../lib/opportunityListing';
import { ApplyActions } from '../../../components/opportunities/ApplyActions';
import { ListingTile } from '../../../components/opportunities/ListingTile';
import { ShareButton } from '../../../components/opportunities/ShareButton';
import { detailPictureOf } from '../../../lib/listing-image';
import { recordView } from '../../../lib/views';
import { MatchBadge } from '../../../components/ui/MatchBadge';

// One listing of a category without a screen of its own (volunteering, scholarships, fellowships, training, mentorship): the organisation, the key
// facts, the description, who can apply and what it offers, and Apply (see ApplyActions).

function Fact({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 }}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.primary10, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={Colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 11, color: Colors.textMuted }} className="font-sans">{label}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: Colors.textBody, marginTop: 1 }} className="font-sans">{value}</Text>
      </View>
    </View>
  );
}

function Section({ title, lines, text }: { title: string; lines: string[]; text?: unknown }) {
  if (lines.length === 0) return null;
  // Text that uses formatting (a heading, a list, bold, a link) is shown formatted; plain text keeps its lines as bullets, as it always did.
  if (typeof text === 'string' && hasRichMarks(text)) {
    return (
      <View style={{ marginTop: 22 }}>
        <Text style={{ fontSize: 16, color: Colors.textBody, marginBottom: 8 }} className="font-heading font-bold">{title}</Text>
        <RichText text={text} textStyle={{ fontSize: 14, lineHeight: 22, color: Colors.textMuted }} />
      </View>
    );
  }
  return (
    <View style={{ marginTop: 22 }}>
      <Text style={{ fontSize: 16, color: Colors.textBody, marginBottom: 8 }} className="font-heading font-bold">{title}</Text>
      {lines.length === 1 ? (
        <Text style={{ fontSize: 14, lineHeight: 22, color: Colors.textMuted }} className="font-sans">{lines[0]}</Text>
      ) : (
        lines.map((line, index) => (
          <View key={index} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
            <Text style={{ fontSize: 14, lineHeight: 22, color: Colors.primary }}>•</Text>
            <Text style={{ flex: 1, fontSize: 14, lineHeight: 22, color: Colors.textMuted }} className="font-sans">{line}</Text>
          </View>
        ))
      )}
    </View>
  );
}

export default function OpportunityListingScreen() {
  const router = useRouter();
  const { id, key } = useLocalSearchParams<{ id: string; key?: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const category = getOpportunityCategory(key);
  const [isSaved, toggleSave] = useSaved(id ? String(id) : undefined, 'jobs');
  const [item, setItem] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  const picture = detailPictureOf(item);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 }}>
        <TouchableOpacity
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2', backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center' }}
        >
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: '#1A1A1A', paddingLeft: 56, paddingRight: 8 }} className="font-sans">
          {category?.title ?? 'Opportunity'}
        </Text>
        <ShareButton
          item={item}
          style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2', backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center', marginRight: 10 }}
        />
        <TouchableOpacity
          onPress={toggleSave}
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Remove from saved' : 'Save opportunity'}
          style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: isSaved ? Colors.primary : '#E5E6F2', backgroundColor: isSaved ? Colors.primary : '#FFFFFF', justifyContent: 'center', alignItems: 'center' }}
        >
          <Bookmark size={18} color={isSaved ? '#FFFFFF' : '#8A8D9F'} fill={isSaved ? '#FFFFFF' : 'transparent'} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {/* Organisation and title */}
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <ListingTile uri={picture.uri} fit={picture.fit} initial={(org || item.title || '?').charAt(0).toUpperCase()} size={72} radius={18} fontSize={30} />
          {!!org && <Text style={{ fontSize: 13, color: Colors.textMuted, marginTop: 12 }} className="font-sans">{org}</Text>}
          <Text style={{ fontSize: 22, lineHeight: 29, color: Colors.textBody, textAlign: 'center', marginTop: 4 }} className="font-heading font-bold">{item.title}</Text>
          <View style={{ marginTop: 12, backgroundColor: closed ? '#FEE2E2' : badge.tone === 'soon' ? '#FEF3C7' : badge.tone === 'open' ? '#DCFCE7' : '#EEF0F6', borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: closed ? '#DC2626' : badge.tone === 'soon' ? '#B45309' : badge.tone === 'open' ? '#15803D' : '#6B7280' }} className="font-sans">
              {badge.text}
            </Text>
          </View>
          <MatchBadge id={String(item.id)} style={{ marginTop: 8 }} />
        </View>

        {/* Key facts */}
        <View style={{ backgroundColor: Colors.bgCard, borderRadius: Radius.card, paddingHorizontal: 16, paddingVertical: 6, marginTop: 22 }}>
          {!!deadline && <Fact icon={CalendarClock} label="Deadline" value={deadline} />}
          {!!place && <Fact icon={MapPin} label="Location" value={place} />}
          {!!format && <Fact icon={Laptop} label="Format" value={format} />}
          {!!fundingOf(item) && <Fact icon={Wallet} label="Cost or funding" value={String(fundingOf(item))} />}
          {!!item.costLabel && !!item.fundingType && <Fact icon={Wallet} label="Cost details" value={String(item.costLabel)} />}
          {!!item.durationLabel && <Fact icon={Timer} label="Duration" value={String(item.durationLabel)} />}
          {!!item.level && <Fact icon={Layers} label="Level" value={String(item.level)} />}
          {!!item.focusArea && <Fact icon={Tag} label="Focus" value={String(item.focusArea)} />}
          {!!item.certificateOffered && <Fact icon={BadgeCheck} label="Certificate" value="Offered" />}
        </View>

        <Section title="About" lines={toLines(item.description)} text={item.description} />
        <Section title="Who can apply" lines={toLines(item.eligibility)} text={item.eligibility} />
        <Section title="What it offers" lines={toLines(item.benefits)} text={item.benefits} />
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <ApplyActions item={item} />
      </View>
    </SafeAreaView>
  );
}
