import { Text, TouchableOpacity, View } from 'react-native';
import { Bookmark, Sparkles } from 'lucide-react-native';
import { Colors, Radius } from '../../constants/design';
import { useMatches } from '../../lib/matches';
import { useSaved } from '../../lib/useSaved';
import { listingCoverOf } from '../../lib/listing-image';
import { ListingBanner } from './ListingBanner';

/** The square picture. The text column is as tall, so the picture fills the height of the card with the same space on every side. */
const PICTURE_SIZE = 116;

export type BadgeTone = 'soon' | 'open' | 'closed' | 'none';

/** Only an urgent or a missed deadline is coloured, so those two stand out in a long list. */
const WHEN_COLOR: Record<BadgeTone, string> = {
  soon: Colors.warning,
  open: Colors.textHeading,
  none: Colors.textMuted,
  closed: Colors.error,
};

export type OpportunityCardProps = {
  id: string;
  /** Which saved list the bookmark belongs to. */
  savedType: 'jobs' | 'internships' | 'events' | 'grants';
  title: string;
  organization?: string;
  /** What kind of listing it is, for screen readers: Job, Event, Funding... */
  typeLabel: string;
  /** The listing's own picture, when it has one. */
  imageUrl?: string | null;
  /** When it closes: "4 days left", "Closed 30 Nov"... */
  when: { text: string; tone: BadgeTone };
  /** One fact beside the deadline: what it pays, or where it is. */
  fact?: string;
  onPress: () => void;
};

/**
 * The one card every kind of opportunity uses: a square picture (or the organisation's letter), who offers it, the title, and one line with the
 * deadline and a fact. A listing that fits the person's CV shows its match in place of the organisation, which the title and picture usually name.
 */
export function OpportunityCard({ id, savedType, title, organization, typeLabel, imageUrl, when, fact, onPress }: OpportunityCardProps) {
  const [isSaved, toggleSave] = useSaved(id, savedType);
  const match = useMatches().scores[String(id)];
  const letter = (organization || title || '?').trim().charAt(0).toUpperCase();
  const closed = when.tone === 'closed';

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[typeLabel, title, organization, match === undefined ? '' : `${match}% match with your CV`, when.text, fact].filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', gap: 16, padding: 12, marginBottom: 12, backgroundColor: Colors.bgCard, borderRadius: Radius.card }}
    >
      <ListingBanner
        uri={imageUrl}
        style={{
          width: PICTURE_SIZE, height: PICTURE_SIZE, borderRadius: Radius.control, overflow: 'hidden', opacity: closed ? 0.5 : 1,
          backgroundColor: Colors.primaryChip, alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ color: Colors.primaryDark, fontSize: 40, lineHeight: 48, fontWeight: '700' }} className="font-heading">{letter}</Text>
      </ListingBanner>

      {/* minHeight, not height: with a large text size on the phone the card grows instead of cutting words off. */}
      <View style={{ flex: 1, minHeight: PICTURE_SIZE, justifyContent: 'space-between' }}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 }}>
            {match === undefined ? (
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, lineHeight: 18, color: Colors.textMuted }} className="font-sans">{organization}</Text>
            ) : (
              <View testID="match-badge" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Sparkles size={14} color={Colors.success} />
                <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, fontWeight: '600', color: Colors.success }} className="font-sans">{`${match}% match`}</Text>
              </View>
            )}
            <TouchableOpacity
              onPress={(e) => { e.stopPropagation(); toggleSave(); }}
              accessibilityRole="button"
              accessibilityLabel={isSaved ? 'Remove from saved' : 'Save opportunity'}
              hitSlop={12}
            >
              <Bookmark size={22} color={isSaved ? Colors.primary : Colors.textMuted} fill={isSaved ? Colors.primary : 'transparent'} />
            </TouchableOpacity>
          </View>
          <Text numberOfLines={3} style={{ fontSize: 15, lineHeight: 20, color: Colors.textHeading }} className="font-heading font-semibold">{title}</Text>
        </View>

        <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: Colors.textMuted }} className="font-sans">
          <Text style={{ fontWeight: '600', color: WHEN_COLOR[when.tone] }}>{when.text}</Text>
          {fact ? ` · ${fact}` : ''}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

/** The first picture a listing carries, if any. */
export const pictureOf = (item: Record<string, any>): string | null => listingCoverOf(item);
