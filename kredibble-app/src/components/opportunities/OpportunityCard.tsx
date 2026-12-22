import { Image, Text, TouchableOpacity, View } from 'react-native';
import { Bookmark } from 'lucide-react-native';
import { Colors, Radius } from '../../constants/design';
import { useSaved } from '../../lib/useSaved';
import { MatchBadge } from '../ui/MatchBadge';

/** Every banner is this tall, whatever the type of listing. */
export const BANNER_HEIGHT = 112;

export type BadgeTone = 'soon' | 'open' | 'closed' | 'none';

const BADGE: Record<BadgeTone, { bg: string; fg: string }> = {
  soon: { bg: '#FEF3C7', fg: '#B45309' },
  open: { bg: '#DCFCE7', fg: '#15803D' },
  closed: { bg: '#FEE2E2', fg: '#DC2626' },
  none: { bg: '#EEF0F6', fg: '#6B7280' },
};

export type OpportunityCardProps = {
  id: string;
  /** Which saved list the bookmark belongs to. */
  savedType: 'jobs' | 'internships' | 'events' | 'grants';
  title: string;
  organization?: string;
  /** Small label on the banner when there is no picture: JOB, EVENT, FUNDING... */
  typeLabel: string;
  /** The listing's own picture, when it has one. */
  imageUrl?: string | null;
  /** Short key facts (date, location, job type...). */
  facts?: string[];
  status?: { text: string; tone: BadgeTone } | null;
  viewedBy?: string;
  onPress: () => void;
};

/** The one card every kind of opportunity uses: a banner (picture, or the brand colour with the organisation's letter), then the facts. */
export function OpportunityCard({ id, savedType, title, organization, typeLabel, imageUrl, facts = [], status, viewedBy, onPress }: OpportunityCardProps) {
  const [isSaved, toggleSave] = useSaved(id, savedType);
  const letter = (organization || title || '?').trim().charAt(0).toUpperCase();
  const tone = status ? BADGE[status.tone] : null;
  const shown = facts.filter(Boolean);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      style={{ backgroundColor: Colors.bgCard, borderRadius: Radius.card, overflow: 'hidden', marginBottom: 14, opacity: status?.tone === 'closed' ? 0.75 : 1 }}
    >
      <View style={{ height: BANNER_HEIGHT, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        ) : (
          <>
            <Text style={{ color: '#FFFFFF', fontSize: 40, fontWeight: 'bold' }} className="font-heading">{letter}</Text>
            <View style={{ position: 'absolute', left: 12, bottom: 10, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 }} className="font-sans">{typeLabel.toUpperCase()}</Text>
            </View>
          </>
        )}
      </View>

      <View style={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 20, color: Colors.textBody }} className="font-heading font-semibold">{title}</Text>
            {!!organization && (
              <Text numberOfLines={1} style={{ fontSize: 12, color: Colors.textMuted, marginTop: 2 }} className="font-sans">{organization}</Text>
            )}
            {shown.map((fact) => (
              <Text key={fact} numberOfLines={1} style={{ fontSize: 12, color: Colors.textMuted, marginTop: 2 }} className="font-sans">{fact}</Text>
            ))}
          </View>
          <TouchableOpacity
            onPress={(e) => { e.stopPropagation(); toggleSave(); }}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? 'Remove from saved' : 'Save opportunity'}
            style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: isSaved ? Colors.primary : '#E5E6F2', backgroundColor: isSaved ? Colors.primary : 'transparent', justifyContent: 'center', alignItems: 'center' }}
          >
            <Bookmark size={16} color={isSaved ? '#FFFFFF' : '#8A8D9F'} fill={isSaved ? '#FFFFFF' : 'transparent'} />
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
            {status && tone && (
              <View style={{ backgroundColor: tone.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ fontSize: 11, color: tone.fg, fontWeight: '600' }} className="font-sans">{status.text}</Text>
              </View>
            )}
            {!!viewedBy && <Text numberOfLines={1} style={{ fontSize: 11, color: Colors.textMuted, flexShrink: 1 }} className="font-sans">{viewedBy}</Text>}
          </View>
          <MatchBadge id={id} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** The first picture a listing carries, if any. */
export const pictureOf = (item: Record<string, any>): string | null =>
  [item.imageUrl, item.coverImage, item.organizationLogo, item.logoUrl].find((v) => typeof v === 'string' && /^https?:\/\//.test(v)) ?? null;
