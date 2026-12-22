import { Text, View } from 'react-native';
import { Colors } from '../../constants/design';
import { unreadLabel } from '../../lib/channel-unread';

/** How many new posts a channel has for this person; nothing when there are none. */
export function UnreadBadge({ count }: { count?: number }) {
  const label = unreadLabel(count);
  if (!label) return null;
  return (
    <View
      accessible
      accessibilityLabel={count === 1 ? '1 new message' : `${label} new messages`}
      testID="channel-unread"
      style={{ backgroundColor: Colors.primary, borderRadius: 12, minWidth: 22, height: 22, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 }}
    >
      <Text style={{ color: Colors.white, fontSize: 11, fontWeight: 'bold' }}>{label}</Text>
    </View>
  );
}
