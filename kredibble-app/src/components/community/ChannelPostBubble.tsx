import { memo, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Eye, FaceSlightlySmilingPlus, X, MessageCircle, MessageCircleOff } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import type { ChatMessage } from '../../lib/api';
import { POST_REACTIONS, compactCount } from '../../lib/post-engagement';
import { senderTitleOf, timeOf } from '../../lib/channel-chat';

type Props = {
  post: ChatMessage;
  pickerOpen: boolean;
  onOpenPicker: (post: ChatMessage) => void;
  onReact: (post: ChatMessage, emoji: string) => void;
  onOpenThread: (post: ChatMessage) => void;
};

/**
 * One announcement on the channel screen, as on a WhatsApp channel: a white bubble with a tail, who sent it, the text, the view count
 * and time, the reactions in a small pill under the bubble, and the replies link. Holding the bubble (or tapping the smiley beside it,
 * or the reaction pill) opens the six reactions above it; tapping your own reaction again takes it back.
 */
function ChannelPostBubbleImpl({ post, pickerOpen, onOpenPicker, onReact, onOpenThread }: Props) {
  const [viewing, setViewing] = useState(false);
  const reactions = post.reactions ?? [];
  const total = reactions.reduce((sum, reaction) => sum + reaction.count, 0);
  const repliesLabel = post.allowReplies
    ? post.replyCount === 0 ? 'Reply' : `${compactCount(post.replyCount)} ${post.replyCount === 1 ? 'reply' : 'replies'}`
    : post.replyCount > 0 ? `Replies off · ${compactCount(post.replyCount)}` : null;

  return (
    <View style={styles.wrap}>
      {pickerOpen && (
        <Animated.View entering={ZoomIn.duration(160)} style={styles.picker} testID={`channel-reaction-picker-${post.id}`}>
          {POST_REACTIONS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              onPress={() => onReact(post, emoji)}
              accessibilityRole="button"
              accessibilityLabel={post.myReaction === emoji ? `Take back ${emoji}` : `React ${emoji}`}
              style={[styles.pickerItem, post.myReaction === emoji && styles.pickerItemMine]}
            >
              <Text style={styles.pickerEmoji}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </Animated.View>
      )}

      <View style={styles.row}>
        <View style={styles.bubbleColumn}>
          {/* The tail on the bubble's top-left corner */}
          <Svg width={10} height={14} style={styles.tail} accessible={false}>
            <Path d="M10 0H2.5C.6 0-.4 2.2.8 3.6L10 14z" fill={Colors.white} />
          </Svg>
          <Pressable
            onLongPress={() => onOpenPicker(post)}
            delayLongPress={280}
            accessibilityRole="text"
            accessibilityHint="Hold to react"
            testID={`channel-post-${post.id}`}
          >
            <View style={styles.bubble}>
              <Text style={styles.sender} numberOfLines={1} className="font-sans">
                {post.senderName}
                {!!senderTitleOf(post.senderRole) && <Text style={styles.senderOrg}>{'  ·  ' + senderTitleOf(post.senderRole)}</Text>}
              </Text>
              {!!post.imageUrl && (
                <TouchableOpacity activeOpacity={0.9} onPress={() => setViewing(true)} accessibilityRole="imagebutton" accessibilityLabel="Open picture" style={styles.pictureWrap}>
                  <Image source={{ uri: post.imageUrl }} style={styles.picture} resizeMode="cover" />
                </TouchableOpacity>
              )}
              {!!post.body && <Text style={styles.body} className="font-sans" selectable>{post.body}</Text>}
              <View style={styles.meta}>
                {(post.viewCount ?? 0) > 0 && (
                  <View style={styles.metaItem} accessibilityLabel={`${post.viewCount} views`}>
                    <Eye size={12} color={Colors.textMuted} />
                    <Text style={styles.metaText} className="font-sans">{compactCount(post.viewCount ?? 0)}</Text>
                  </View>
                )}
                <Text style={styles.metaText} className="font-sans">{timeOf(post.createdAt)}</Text>
              </View>
            </View>
          </Pressable>

          {total > 0 && (
            <TouchableOpacity
              onPress={() => onOpenPicker(post)}
              accessibilityRole="button"
              accessibilityLabel={`${total} reactions${post.myReaction ? `, yours is ${post.myReaction}` : ''}. Tap to react`}
              style={[styles.reactionPill, !!post.myReaction && styles.reactionPillMine]}
              testID={`channel-reactions-${post.id}`}
            >
              <Text style={styles.reactionEmojis}>{reactions.slice(0, 3).map((reaction) => reaction.emoji).join('')}</Text>
              <Text style={[styles.reactionCount, !!post.myReaction && styles.reactionCountMine]} className="font-sans">{compactCount(total)}</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => onOpenPicker(post)}
          accessibilityRole="button"
          accessibilityLabel="React to this post"
          hitSlop={8}
          style={styles.reactButton}
          testID={`channel-react-${post.id}`}
        >
          <FaceSlightlySmilingPlus size={17} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>

      {!!post.imageUrl && (
        <Modal visible={viewing} transparent animationType="fade" onRequestClose={() => setViewing(false)}>
          <View style={styles.viewer}>
            <Image source={{ uri: post.imageUrl }} style={styles.viewerImage} resizeMode="contain" />
            <TouchableOpacity onPress={() => setViewing(false)} accessibilityRole="button" accessibilityLabel="Close picture" style={styles.viewerClose} hitSlop={10}>
              <X size={22} color={Colors.white} />
            </TouchableOpacity>
          </View>
        </Modal>
      )}

      {repliesLabel && (
        <TouchableOpacity
          onPress={() => onOpenThread(post)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={post.allowReplies ? 'Open replies' : 'Replies are off'}
          style={[styles.replies, total > 0 && styles.repliesAfterPill]}
        >
          {post.allowReplies ? <MessageCircle size={15} color={Colors.primary} /> : <MessageCircleOff size={15} color={Colors.textMuted} />}
          <Text style={[styles.repliesText, !post.allowReplies && { color: Colors.textMuted }]} className="font-sans">{repliesLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export const ChannelPostBubble = memo(ChannelPostBubbleImpl);

const styles = StyleSheet.create({
  wrap: { marginBottom: 14, paddingLeft: 8 },
  picker: {
    alignSelf: 'flex-start', flexDirection: 'row', gap: 2, marginBottom: 8, paddingHorizontal: 6, paddingVertical: 5, borderRadius: 9999,
    backgroundColor: Colors.white, shadowColor: '#1F1147', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  pickerItem: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pickerItemMine: { backgroundColor: Colors.primary10 },
  pickerEmoji: { fontSize: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bubbleColumn: { maxWidth: '84%', flexShrink: 1 },
  tail: { position: 'absolute', left: -8, top: 0 },
  bubble: {
    backgroundColor: Colors.white, borderRadius: 16, borderTopLeftRadius: 2, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, minWidth: 120,
  },
  sender: { fontSize: 12.5, fontWeight: '700', color: Colors.accent700, marginBottom: 3 },
  senderOrg: { fontWeight: '600', color: Colors.primary },
  pictureWrap: { marginTop: 2, marginBottom: 6, marginHorizontal: -6, borderRadius: 10, overflow: 'hidden' },
  picture: { width: '100%', aspectRatio: 1, backgroundColor: '#F3F2F8' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' },
  viewerImage: { width: '100%', height: '85%' },
  viewerClose: { position: 'absolute', top: 48, right: 18, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  body: { fontSize: 15, lineHeight: 21, color: Colors.textBody },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  metaText: { fontSize: 11, color: Colors.textMuted },
  reactionPill: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -6, marginLeft: 10, paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 9999, backgroundColor: Colors.white, borderWidth: 1, borderColor: '#ECEAF5',
    shadowColor: '#1F1147', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  reactionPillMine: { borderColor: Colors.primary, backgroundColor: '#F6F2FF' },
  reactionEmojis: { fontSize: 13 },
  reactionCount: { fontSize: 12, fontWeight: '600', color: Colors.textMuted },
  reactionCountMine: { color: Colors.primary },
  reactButton: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1, borderColor: '#ECEAF5',
  },
  replies: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginLeft: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  repliesAfterPill: { marginTop: 6 },
  repliesText: { fontSize: 13, fontWeight: '600', color: Colors.primary },
});
