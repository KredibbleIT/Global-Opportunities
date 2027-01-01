import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLeaveRemovedChannel } from '../../lib/useChannelRemoved';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Image, Pressable,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronDown, ChevronLeft, ImagePlus, Megaphone, Send, X } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { useToast } from '../../components/ui/ToastProvider';
import { socketService } from '../../lib/socket';
import {
  getChannel, getChannelMessages, sendChannelMessage, setChannelMessageReaction, uploadFile, type ChatMessage,
} from '../../lib/api';
import { pickImage } from '../../lib/file-picker';
import { CHANNEL_VIEWABILITY, useChannelViews } from '../../lib/useChannelViews';
import { followersLabel, nextChannelReaction, withDayDividers, withMyReaction, type ChannelRow } from '../../lib/channel-chat';
import { ChannelAvatar } from '../../components/community/ChannelAvatar';
import { ChannelPattern } from '../../components/community/ChannelPattern';
import { ChannelPostBubble } from '../../components/community/ChannelPostBubble';

/** How far from the newest post the reader has scrolled before the "back to latest" button shows. */
const SHOW_LATEST_AFTER = 260;
/** The announcement id of a list row, or null for a date divider (only announcements count views). */
const postIdOfRow = (item: unknown): string | null => ((item as ChannelRow)?.kind === 'post' ? (item as Extract<ChannelRow, { kind: 'post' }>).post.id : null);

/**
 * A channel works like a WhatsApp channel: admins post, everyone reads, and each post says whether members may reply. The screen has
 * the channel's picture, name and followers at the top, a doodle wallpaper, date dividers, and announcements as bubbles with their view
 * count, reactions (hold a post or tap the smiley; one per person) and replies. New posts, reply counts, reactions and the replies
 * setting update live over the socket. Each post a member sees counts once as a view.
 */
export default function ChannelChatScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; name?: string }>();
  const channelId = String(params.id || '');
  useLeaveRemovedChannel(channelId);
  const { showToast } = useToast();

  const [posts, setPosts] = useState<ChatMessage[] | null>(null);
  const [channel, setChannel] = useState<{ name?: string; avatar?: string; memberCount?: number } | null>(null);
  const [canPost, setCanPost] = useState(false);
  const [draft, setDraft] = useState('');
  const [picture, setPicture] = useState<{ uri: string; name: string; mimeType?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [showLatest, setShowLatest] = useState(false);
  const listRef = useRef<FlatList<ChannelRow>>(null);
  const nearBottom = useRef(true);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    getChannelMessages(channelId)
      .then(result => {
        if (cancelled) return;
        setPosts(result.posts);
        setCanPost(result.canPost);
      })
      .catch(err => { if (!cancelled) setFailed(err instanceof Error ? err.message : 'Could not load the channel.'); });
    return () => { cancelled = true; };
  }, [channelId]);

  // The header's picture, name and follower count; the screen works without them. Read again when coming back from the channel's
  // info screen, where an admin may have changed them.
  useFocusEffect(useCallback(() => {
    if (!channelId) return;
    getChannel(channelId).then(found => setChannel(found)).catch(() => undefined);
  }, [channelId]));

  // Live updates: a new post, a reply (bumps the count), a changed replies setting, or new reaction totals.
  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    let attached: any = null;
    let closeChannel: (() => void) | undefined;

    const onMessage = (message: ChatMessage) => {
      if (message?.channelId !== channelId) return;
      if (message.parentId) {
        setPosts(prev => prev?.map(p => (p.id === message.parentId ? { ...p, replyCount: p.replyCount + 1 } : p)) ?? prev);
      } else {
        setPosts(prev => (prev && prev.some(p => p.id === message.id) ? prev : [...(prev ?? []), message]));
      }
    };
    const onUpdated = (message: ChatMessage) => {
      if (message?.channelId !== channelId) return;
      setPosts(prev => prev?.map(p => (p.id === message.id ? { ...p, allowReplies: message.allowReplies } : p)) ?? prev);
    };
    const onReactions = (update: { channelId: string; messageId: string; reactions: ChatMessage['reactions'] }) => {
      if (update?.channelId !== channelId) return;
      setPosts(prev => prev?.map(p => (p.id === update.messageId ? { ...p, reactions: update.reactions ?? [] } : p)) ?? prev);
    };

    socketService
      .connect()
      .then(() => {
        if (cancelled || !socketService.socket) return;
        attached = socketService.socket;
        closeChannel = socketService.joinChannel(channelId);
        attached.on('chat_message', onMessage);
        attached.on('chat_message_updated', onUpdated);
        attached.on('chat_message_reactions', onReactions);
      })
      .catch(() => {
        // Realtime is an enhancement; the posts above still load.
      });
    return () => {
      cancelled = true;
      closeChannel?.();
      if (attached) {
        attached.off('chat_message', onMessage);
        attached.off('chat_message_updated', onUpdated);
        attached.off('chat_message_reactions', onReactions);
      }
    };
  }, [channelId]);

  // Views: posts that come on screen are counted once, in small batches.
  const onViewableItemsChanged = useChannelViews(channelId, postIdOfRow);

  const choosePicture = async () => {
    try {
      const picked = await pickImage({ allowsEditing: false, quality: 0.8 });
      if (picked) setPicture({ uri: picked.uri, name: picked.name, mimeType: picked.mimeType });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'We could not open your photos.', 'error');
    }
  };

  const send = async () => {
    const body = draft.trim();
    if ((!body && !picture) || sending) return;
    setSending(true);
    try {
      // A picture is uploaded first; the text then goes with it as its caption.
      const imageUrl = picture ? (await uploadFile(picture, 'post-images')).url : undefined;
      const saved = await sendChannelMessage(channelId, body, imageUrl ? { imageUrl } : {});
      setPosts(prev => (prev && prev.some(p => p.id === saved.id) ? prev : [...(prev ?? []), saved]));
      setDraft('');
      setPicture(null);
      nearBottom.current = true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Your post could not be sent.', 'error');
    } finally {
      setSending(false);
    }
  };

  const openThread = useCallback((post: ChatMessage) =>
    router.push({ pathname: '/community/thread', params: { channelId, messageId: post.id, name: params.name ? String(params.name) : '' } } as any),
  [router, channelId, params.name]);

  const openPicker = useCallback((post: ChatMessage) => setPickerFor(current => (current === post.id ? null : post.id)), []);

  // Reactions change on screen straight away; the server's totals replace them, and a failure puts the post back as it was.
  const react = useCallback(async (post: ChatMessage, emoji: string) => {
    setPickerFor(null);
    const next = nextChannelReaction(post, emoji);
    setPosts(prev => prev?.map(p => (p.id === post.id ? withMyReaction(p, next) : p)) ?? prev);
    try {
      const saved = await setChannelMessageReaction(channelId, post.id, next);
      setPosts(prev => prev?.map(p => (p.id === post.id ? { ...p, reactions: saved.reactions, myReaction: saved.myReaction } : p)) ?? prev);
    } catch (err) {
      setPosts(prev => prev?.map(p => (p.id === post.id ? { ...p, reactions: post.reactions, myReaction: post.myReaction } : p)) ?? prev);
      showToast(err instanceof Error ? err.message : 'Your reaction could not be saved.', 'error');
    }
  }, [channelId, showToast]);

  const rows = useMemo(() => withDayDividers(posts ?? []), [posts]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const fromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    nearBottom.current = fromBottom < 80;
    setShowLatest(fromBottom > SHOW_LATEST_AFTER);
  };

  const title = channel?.name || (params.name ? String(params.name) : 'Channel');
  const followers = followersLabel(channel?.memberCount);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.white }} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header: back, the channel's picture, name and followers */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#EEEDF5', backgroundColor: Colors.white }}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/community' as any))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <ChevronLeft size={24} color={Colors.textBody} />
        </TouchableOpacity>
        {/* Tapping the picture or name opens the channel's profile, where an admin can edit it. */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push({ pathname: '/community/channel-info', params: { id: channelId, canEdit: canPost ? '1' : '0' } } as any)}
          accessibilityRole="button"
          accessibilityLabel={`${title}, channel info`}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
        >
          <ChannelAvatar uri={channel?.avatar} name={title} size={38} marginRight={10} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontSize: 16, color: Colors.textBody }} className="font-sans font-bold" accessibilityRole="header">{title}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: Colors.textMuted, marginTop: 1 }} className="font-sans">
              {followers ? `Channel · ${followers}` : 'Channel'}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#ECE8F6' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>
          <ChannelPattern />
          {posts === null && !failed ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={Colors.primary} />
            </View>
          ) : failed ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <Text style={{ color: Colors.textMuted, textAlign: 'center' }} className="font-sans">{failed}</Text>
            </View>
          ) : (
            <Pressable style={{ flex: 1 }} onPress={() => setPickerFor(null)} accessible={false}>
              <FlatList
                ref={listRef}
                data={rows}
                keyExtractor={row => row.key}
                extraData={pickerFor}
                contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 16, flexGrow: 1 }}
                onContentSizeChange={() => { if (nearBottom.current) listRef.current?.scrollToEnd({ animated: false }); }}
                onScroll={onScroll}
                scrollEventThrottle={64}
                onScrollBeginDrag={() => setPickerFor(null)}
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={CHANNEL_VIEWABILITY}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
                    <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                      <Megaphone size={24} color={Colors.primary} />
                    </View>
                    <Text style={{ color: Colors.textMuted, textAlign: 'center', lineHeight: 20 }} className="font-sans">
                      {canPost ? 'No posts yet. Write the first one below.' : 'No posts yet. Updates from the Global Opportunity Desk team will appear here.'}
                    </Text>
                  </View>
                }
                renderItem={({ item }) => (item.kind === 'day' ? (
                  <View style={{ alignItems: 'center', marginVertical: 10 }} accessibilityRole="header">
                    <View style={{ backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 9999, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1, borderColor: '#ECEAF5' }}>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: Colors.textMuted }} className="font-sans">{item.label}</Text>
                    </View>
                  </View>
                ) : (
                  <ChannelPostBubble
                    post={item.post}
                    pickerOpen={pickerFor === item.post.id}
                    onOpenPicker={openPicker}
                    onReact={react}
                    onOpenThread={openThread}
                  />
                ))}
              />
            </Pressable>
          )}

          {showLatest && (
            <TouchableOpacity
              onPress={() => listRef.current?.scrollToEnd({ animated: true })}
              accessibilityRole="button"
              accessibilityLabel="Go to the latest post"
              style={{
                position: 'absolute', right: 14, bottom: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.white,
                alignItems: 'center', justifyContent: 'center', shadowColor: '#1F1147', shadowOpacity: 0.15, shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 }, elevation: 4,
              }}
            >
              <ChevronDown size={22} color={Colors.primary} />
            </TouchableOpacity>
          )}
        </View>

        {canPost ? (
          <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: '#EEEDF5', gap: 6 }}>
            {!!picture && (
              <View style={{ alignSelf: 'flex-start', marginBottom: 2 }}>
                <Image source={{ uri: picture.uri }} style={{ width: 120, height: 120, borderRadius: 12, backgroundColor: '#F3F2F8' }} resizeMode="cover" accessibilityLabel="Picture to send" />
                <TouchableOpacity onPress={() => setPicture(null)} accessibilityRole="button" accessibilityLabel="Remove picture" hitSlop={8}
                  style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' }}>
                  <X size={14} color={Colors.white} />
                </TouchableOpacity>
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              <TouchableOpacity onPress={choosePicture} disabled={sending} accessibilityRole="button" accessibilityLabel="Add a picture"
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
                <ImagePlus size={24} color={Colors.primary} />
              </TouchableOpacity>
              <TextInput accessibilityLabel={picture ? 'Add a caption' : 'Write a post'}
                value={draft}
                onChangeText={setDraft}
                placeholder={picture ? 'Add a caption' : 'Write a post'}
                placeholderTextColor={Colors.textMuted}
                multiline
                maxLength={2000}
                style={{
                  flex: 1, maxHeight: 120, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
                  fontSize: 15, color: Colors.textBody, backgroundColor: '#F3F2F8',
                }}
              />
              <TouchableOpacity
                onPress={send}
                disabled={(!draft.trim() && !picture) || sending}
                accessibilityRole="button"
                accessibilityLabel="Send post"
                style={{
                  width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: (!draft.trim() && !picture) || sending ? Colors.primary10 : Colors.primary,
                }}
              >
                {sending ? <ActivityIndicator color={Colors.primary} /> : <Send size={19} color={!draft.trim() && !picture ? Colors.primary : Colors.white} />}
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={{ paddingVertical: 12, paddingHorizontal: 16, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: '#EEEDF5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Megaphone size={15} color={Colors.textMuted} />
            <Text style={{ fontSize: 12.5, color: Colors.textMuted, textAlign: 'center', flexShrink: 1 }} className="font-sans">
              Only admins post here. Hold a post to react, or reply where replies are on.
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
