import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { useMatches } from '../../lib/matches';

/** "85% Match" for a listing that fits the seeker's CV; nothing otherwise. `row` is the plain line on a detail page. */
export function MatchBadge({ id, row = false, style }: { id: string | number; row?: boolean; style?: StyleProp<ViewStyle> }) {
  const score = useMatches().scores[String(id)];
  if (score === undefined) return null;
  return (
    <View
      testID="match-badge"
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: row ? 8 : 4 },
        row ? null : { backgroundColor: '#DCFCE7', borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 5 },
        style,
      ]}
    >
      <Sparkles size={row ? 16 : 13} color={row ? Colors.success : '#16A34A'} />
      <Text style={{ fontSize: row ? 13 : 10, color: row ? Colors.textBody : '#16A34A', fontWeight: '500' }} className="font-sans">
        {score}% Match
      </Text>
    </View>
  );
}
