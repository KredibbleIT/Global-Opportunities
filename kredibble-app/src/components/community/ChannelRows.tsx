import { Text, TouchableOpacity, View } from 'react-native';
import { X } from 'lucide-react-native';
import { Colors, FontWeight } from '../../constants/design';
import { channelListTime, followersLabel } from '../../lib/channel-chat';
import { ChannelAvatar } from './ChannelAvatar';

type ChannelRowData = {
  id: string;
  name: string;
  avatar?: string;
  followers?: string;
  memberCount?: number;
  lastMessage?: string;
  lastMessageAt?: string | null;
  unreadCount?: number;
};

/**
 * One channel the person follows or manages, as on WhatsApp: the picture, the name and the time of the newest post on one line, the
 * newest post under it and a badge with the posts not yet seen. Unread rows get a purple time and a darker preview.
 */
export function ChannelListRow({ channel, onPress, fallback }: { channel: ChannelRowData; onPress: () => void; fallback?: string }) {
  const unread = Number(channel.unreadCount) || 0;
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${channel.name}${unread ? `, ${unread} unread` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}
    >
      <ChannelAvatar uri={channel.avatar} name={channel.name} size={56} />
      <View style={{ flex: 1, marginLeft: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.divider }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: FontWeight.semibold, color: Colors.textHeading }} className="font-sans">
            {channel.name}
          </Text>
          {!!channel.lastMessageAt && (
            <Text style={{ fontSize: 12, color: unread ? Colors.primary : Colors.textMuted, fontWeight: unread ? '600' : '400' }} className="font-sans">
              {channelListTime(channel.lastMessageAt)}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 3 }}>
          <Text
            numberOfLines={2}
            style={{ flex: 1, fontSize: 14, lineHeight: 19, color: unread ? Colors.textHeading : Colors.textMuted, fontWeight: unread ? '500' : '400' }}
            className="font-sans"
          >
            {channel.lastMessage || fallback || channel.followers || 'No posts yet'}
          </Text>
          {unread > 0 && (
            <View style={{ backgroundColor: Colors.primary, borderRadius: 11, minWidth: 22, height: 22, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: Colors.white, fontSize: 12, fontWeight: 'bold' }}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** A channel the person has not followed yet: picture, name, followers and a rounded Follow button (and an optional ✕ to hide it). */
export function ChannelFindRow({ channel, onFollow, onDismiss, onPress }: { channel: ChannelRowData; onFollow: () => void; onDismiss?: () => void; onPress?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
      <ChannelAvatar uri={channel.avatar} name={channel.name} size={56} />
      <View style={{ flex: 1, marginLeft: 12, flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.divider }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={onPress ? 0.7 : 1} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
          <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: FontWeight.semibold, color: Colors.textHeading }} className="font-sans">{channel.name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13, color: Colors.textMuted, marginTop: 2 }} className="font-sans">{channel.followers || followersLabel(channel.memberCount)}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onFollow}
          accessibilityRole="button"
          accessibilityLabel={`Follow ${channel.name}`}
          style={{ borderWidth: 1.5, borderColor: Colors.primary, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 9999 }}
        >
          <Text style={{ fontSize: 13, color: Colors.primary, fontWeight: '600' }} className="font-sans">Follow</Text>
        </TouchableOpacity>
        {onDismiss && (
          <TouchableOpacity onPress={onDismiss} accessibilityRole="button" accessibilityLabel={`Hide ${channel.name}`} hitSlop={8}>
            <X size={16} color={Colors.textPlaceholder} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
