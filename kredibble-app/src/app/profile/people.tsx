import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronLeft, Link as LinkIcon, Quote, Users } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { initialsOf, showcaseView, type ShowcaseData, type ShowcaseEntry, type ShowcaseKind } from '../../constants/mockShowcase';
import { getShowcase } from '../../lib/showcase';
import { TESTIMONIALS_ID, getApprovedTestimonials, type TestimonialCard } from '../../lib/testimonials';

/**
 * Meet our people (Profile > "Meet our people"): the ambassadors, team, partners and stakeholders the desk features.
 * Read only. The admin dashboard's Showcase page decides who appears (visible entries only, in the admin's order).
 *
 * - Chips filter by category ("All" shows every category with its heading).
 * - A card shows a photo (initials when there is none; round for people, square for organisations), name, role and country, and the
 *   first lines of the bio. Tap a card to read the whole bio.
 * - Organisations carry their category as a tag ("Partners"), and anyone with a website has a "Click here to visit website" link.
 * - States: loading, error with "Try again", and empty ("Nobody to show yet"). Without a backend list the empty state shows in release builds.
 * - GOD-T110: a "Testimonials" chip, after the categories, shows the stories approved in the admin's Testimonials page as quote cards
 *   (lib/testimonials.ts). It appears only when there is at least one; under "All" they follow the categories. If testimonials cannot be
 *   loaded, the rest of the page still shows.
 */
const ALL = 'all';

function Avatar({ entry, kind }: { entry: ShowcaseEntry; kind: ShowcaseKind }) {
  const shape = kind === 'person' ? styles.avatarRound : styles.avatarSquare;
  if (entry.photoUrl) {
    return <Image source={{ uri: entry.photoUrl }} style={[styles.avatar, shape]} accessibilityIgnoresInvertColors accessible={false} />;
  }
  return (
    <View style={[styles.avatar, shape, styles.avatarInitials]} accessible={false}>
      <Text style={styles.avatarText} className="font-sans">{initialsOf(entry.name)}</Text>
    </View>
  );
}

function PersonCard({ entry, kind, tag }: { entry: ShowcaseEntry; kind: ShowcaseKind; tag?: string }) {
  const [open, setOpen] = useState(false);
  const meta = [entry.title, entry.country].filter(Boolean).join(' · ');
  const hasBio = entry.bio.trim().length > 0;
  const website = entry.websiteUrl && /^https?:\/\//i.test(entry.websiteUrl) ? entry.websiteUrl : null;
  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => hasBio && setOpen((value) => !value)}
      // With a link inside, the card is not one block to a screen reader, so the link can be reached.
      accessible={website ? false : undefined}
      accessibilityRole={hasBio ? 'button' : 'text'}
      accessibilityLabel={`${entry.name}. ${meta}.`}
      accessibilityHint={hasBio ? (open ? 'Shows less of the bio' : 'Shows the whole bio') : undefined}
      accessibilityState={hasBio ? { expanded: open } : undefined}
      testID="showcase-card"
    >
      <Avatar entry={entry} kind={kind} />
      <View style={styles.cardBody}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, styles.nameText]} className="font-sans">{entry.name}</Text>
          {!!tag && (
            <View style={styles.tag} testID="showcase-tag">
              <Text style={styles.tagText} className="font-sans">{tag}</Text>
            </View>
          )}
        </View>
        {meta !== '' && <Text style={styles.meta} className="font-sans">{meta}</Text>}
        {hasBio && (
          <Text style={styles.bio} className="font-sans" numberOfLines={open ? undefined : 3}>
            {entry.bio}
          </Text>
        )}
        {website && (
          <TouchableOpacity
            style={styles.website}
            onPress={() => Linking.openURL(website).catch(() => Alert.alert('Visit website', 'Could not open the website link.'))}
            accessibilityRole="link"
            accessibilityLabel={`Visit the website of ${entry.name}`}
            testID="showcase-website"
          >
            <LinkIcon size={14} color={Colors.primary} />
            <Text style={styles.websiteText} className="font-sans">Click here to visit website</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
}

function QuoteCard({ card }: { card: TestimonialCard }) {
  const [open, setOpen] = useState(false);
  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => setOpen((value) => !value)}
      accessibilityRole="button"
      accessibilityLabel={`${card.name}${card.role ? `, ${card.role}` : ''}: ${card.quote}`}
      accessibilityState={{ expanded: open }}
      testID="testimonial-card"
    >
      {card.photoUrl ? (
        <Image source={{ uri: card.photoUrl }} style={[styles.avatar, styles.avatarRound]} accessibilityIgnoresInvertColors accessible={false} />
      ) : (
        <View style={[styles.avatar, styles.avatarRound, styles.avatarInitials]} accessible={false}>
          <Text style={styles.avatarText} className="font-sans">{initialsOf(card.name)}</Text>
        </View>
      )}
      <View style={styles.cardBody}>
        <Quote size={16} color={Colors.primary} accessible={false} />
        <Text style={styles.quote} className="font-sans" numberOfLines={open ? undefined : 4}>{card.quote}</Text>
        <Text style={styles.name} className="font-sans">{card.name}</Text>
        {card.role !== '' && <Text style={styles.meta} className="font-sans">{card.role}</Text>}
      </View>
    </TouchableOpacity>
  );
}

export default function MeetOurPeopleScreen() {
  const router = useRouter();
  const [data, setData] = useState<ShowcaseData | null>(null);
  const [testimonials, setTestimonials] = useState<TestimonialCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string>(ALL);

  // `attempt` changes when "Try again" is pressed, which runs the load again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    // Testimonials never fail the page: getApprovedTestimonials resolves with [] when they cannot be loaded.
    Promise.all([getShowcase(), getApprovedTestimonials()])
      .then(([result, stories]) => {
        if (!alive) return;
        setData(result);
        setTestimonials(stories);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = () => {
    setFailed(false);
    setLoading(true);
    setAttempt((count) => count + 1);
  };

  const groups = useMemo(() => (data ? showcaseView(data) : []), [data]);
  const shown = selected === ALL ? groups : groups.filter((group) => group.category.id === selected);
  const showTestimonials = testimonials.length > 0 && (selected === ALL || selected === TESTIMONIALS_ID);
  const chips = [
    { id: ALL, name: 'All' },
    ...groups.map((group) => ({ id: group.category.id, name: group.category.name })),
    ...(testimonials.length > 0 ? [{ id: TESTIMONIALS_ID, name: 'Testimonials' }] : []),
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))} accessibilityRole="button" accessibilityLabel="Go back">
          <ChevronLeft size={20} color={Colors.textDefault} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} className="font-sans" accessibilityRole="header">Meet our people</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centered} testID="showcase-loading">
          <ActivityIndicator color={Colors.primary} />
          <Text style={styles.stateText} className="font-sans">Loading…</Text>
        </View>
      ) : failed ? (
        <View style={styles.centered} testID="showcase-error">
          <Text style={styles.stateTitle} className="font-sans">We could not load this page</Text>
          <Text style={styles.stateText} className="font-sans">Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retry} onPress={retry} accessibilityRole="button">
            <Text style={styles.retryText} className="font-sans">Try again</Text>
          </TouchableOpacity>
        </View>
      ) : groups.length === 0 && testimonials.length === 0 ? (
        <View style={styles.centered} testID="showcase-empty">
          <Users size={32} color={Colors.textMuted} />
          <Text style={styles.stateTitle} className="font-sans">Nobody to show yet</Text>
          <Text style={styles.stateText} className="font-sans">The ambassadors, team and partners we feature will appear here.</Text>
        </View>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}>
            {chips.map((chip) => {
              const active = chip.id === selected;
              return (
                <TouchableOpacity
                  key={chip.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelected(chip.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`showcase-chip-${chip.id}`}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]} className="font-sans">{chip.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <ScrollView contentContainerStyle={styles.content}>
            {shown.map((group) => (
              <View key={group.category.id} style={styles.section} testID="showcase-group">
                {selected === ALL && (
                  <Text style={styles.sectionTitle} className="font-sans" accessibilityRole="header">{group.category.name}</Text>
                )}
                {group.entries.map((entry) => (
                  <PersonCard key={entry.id} entry={entry} kind={group.category.kind} tag={group.category.kind === 'organisation' ? group.category.name : undefined} />
                ))}
              </View>
            ))}
            {showTestimonials && (
              <View style={styles.section} testID="testimonials-group">
                {selected === ALL && (
                  <Text style={styles.sectionTitle} className="font-sans" accessibilityRole="header">Testimonials</Text>
                )}
                {testimonials.map((card) => (
                  <QuoteCard key={card.id} card={card} />
                ))}
              </View>
            )}
          </ScrollView>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bgScreen },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  backButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Colors.borderDefault, backgroundColor: Colors.bgCard, justifyContent: 'center', alignItems: 'center' },
  headerSpacer: { width: 44 },
  headerTitle: { fontSize: 17, fontWeight: '600', color: Colors.textHeading },
  chipsScroll: { flexGrow: 0 },
  chips: { paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderDefault },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: '500', color: Colors.textMuted },
  chipTextActive: { color: Colors.textOnPrimary, fontWeight: '600' },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.textHeading, marginBottom: 8 },
  card: { flexDirection: 'row', gap: 12, padding: 14, marginBottom: 10, borderRadius: 14, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderDefault, minHeight: 44 },
  avatar: { width: 56, height: 56 },
  avatarRound: { borderRadius: 28 },
  avatarSquare: { borderRadius: 12 },
  avatarInitials: { backgroundColor: Colors.primaryTransparent, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 18, fontWeight: '700', color: Colors.primaryDark },
  cardBody: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  nameText: { flex: 1 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: Colors.primaryTransparent },
  tagText: { fontSize: 11, fontWeight: '600', color: Colors.primaryDark },
  website: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, marginTop: 6 },
  websiteText: { fontSize: 13, fontWeight: '600', color: Colors.primary, textDecorationLine: 'underline' },
  name: { fontSize: 15, fontWeight: '600', color: Colors.textDefault },
  meta: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  bio: { fontSize: 13, lineHeight: 19, color: Colors.textBody, marginTop: 6 },
  quote: { fontSize: 14, lineHeight: 21, color: Colors.textBody, marginTop: 4, marginBottom: 8 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8 },
  stateTitle: { fontSize: 16, fontWeight: '600', color: Colors.textHeading, textAlign: 'center' },
  stateText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
  retry: { marginTop: 8, minHeight: 44, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center', backgroundColor: Colors.primary },
  retryText: { fontSize: 14, fontWeight: '600', color: Colors.textOnPrimary },
});
