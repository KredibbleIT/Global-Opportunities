import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, ChevronLeft, Pencil } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { useToast } from '../../components/ui/ToastProvider';
import { ChannelAvatar } from '../../components/community/ChannelAvatar';
import { getChannel, getChannelMessages, updateChannel, uploadFile } from '../../lib/api';
import { pickImage } from '../../lib/file-picker';
import { followersLabel } from '../../lib/channel-chat';

type Channel = { name?: string; bio?: string; avatar?: string; category?: string; memberCount?: number; membersCanReply?: boolean };
type NewPicture = { uri: string; name: string; mimeType?: string };

const NAME_MAX = 80;
const BIO_MAX = 1000;

/**
 * A channel's profile, as on a WhatsApp channel: its picture, name, followers and description for everyone. The person who created the
 * channel, and its admins, also get an Edit button to change the picture (or take it off), the name and the description. The server
 * checks the right again, so a crafted request from anyone else is refused.
 */
export default function ChannelInfoScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ id?: string; canEdit?: string }>();
  const channelId = String(params.id || '');
  // The screen that opened this one usually knows already; asking the server settles it for the cases it does not (a deep link, the feed).
  const [canEdit, setCanEdit] = useState(params.canEdit === '1');

  const [channel, setChannel] = useState<Channel | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [picture, setPicture] = useState<NewPicture | null>(null);
  const [removePicture, setRemovePicture] = useState(false);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    getChannel(channelId)
      .then((found) => { if (!cancelled) setChannel(found); })
      .catch((err) => { if (!cancelled) setFailed(err instanceof Error ? err.message : 'Could not load this channel.'); });
    getChannelMessages(channelId).then((result) => { if (!cancelled) setCanEdit(result.canPost); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [channelId]);

  // Channel setting for managers, as in WhatsApp's group settings: whether members may reply to new posts. Saved at once.
  const toggleReplies = async (value: boolean) => {
    if (!channel) return;
    const before = channel.membersCanReply !== false;
    setChannel({ ...channel, membersCanReply: value });
    try {
      await updateChannel(channelId, { membersCanReply: value });
    } catch (err) {
      setChannel((c) => (c ? { ...c, membersCanReply: before } : c));
      showToast(err instanceof Error ? err.message : 'The setting could not be saved.', 'error');
    }
  };

  const startEditing = () => {
    setName(channel?.name ?? '');
    setBio(channel?.bio ?? '');
    setPicture(null);
    setRemovePicture(false);
    setEditing(true);
  };

  const choosePicture = async () => {
    try {
      const picked = await pickImage();
      if (picked) {
        setPicture({ uri: picked.uri, name: picked.name, mimeType: picked.mimeType });
        setRemovePicture(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'We could not open your photos.', 'error');
    }
  };

  const save = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast('The channel needs a name.', 'info');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const update: Record<string, unknown> = { name: trimmedName, bio: bio.trim() };
      // A new picture is uploaded first and the channel keeps its address; an empty one takes the picture off.
      if (picture) update.avatar = (await uploadFile(picture, 'channel-avatars')).url;
      else if (removePicture) update.avatar = '';
      const saved = await updateChannel(channelId, update);
      setChannel((current) => ({ ...current, ...saved, avatar: saved?.avatar || undefined }));
      setEditing(false);
      showToast('Channel updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The channel could not be updated.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const shownAvatar = editing ? (removePicture ? undefined : picture?.uri ?? channel?.avatar) : channel?.avatar;
  const shownName = editing ? name : channel?.name;
  const followers = followersLabel(channel?.memberCount);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: '#EEEDF5' }}>
        <TouchableOpacity
          onPress={() => (editing ? setEditing(false) : router.canGoBack() ? router.back() : router.replace('/(tabs)/community' as never))}
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Cancel editing' : 'Back'}
          hitSlop={8}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <ChevronLeft size={24} color={Colors.textBody} />
        </TouchableOpacity>
        <Text style={{ flex: 1, fontSize: 17, color: Colors.textBody }} className="font-sans font-semibold">{editing ? 'Edit channel' : 'Channel info'}</Text>
        {canEdit && !editing && !!channel && (
          <TouchableOpacity onPress={startEditing} accessibilityRole="button" accessibilityLabel="Edit channel" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 40 }}>
            <Pencil size={16} color={Colors.primary} />
            <Text style={{ color: Colors.primary, fontSize: 15 }} className="font-sans font-semibold">Edit</Text>
          </TouchableOpacity>
        )}
        {editing && (
          <TouchableOpacity onPress={save} disabled={saving} accessibilityRole="button" accessibilityLabel="Save changes" hitSlop={8} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
            {saving ? <ActivityIndicator color={Colors.primary} /> : <Text style={{ color: Colors.primary, fontSize: 15 }} className="font-sans font-bold">Save</Text>}
          </TouchableOpacity>
        )}
      </View>

      {!channel && !failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={Colors.primary} /></View>
      ) : failed || !channel ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ color: Colors.textMuted, textAlign: 'center' }} className="font-sans">{failed}</Text>
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
            <View style={{ alignItems: 'center', backgroundColor: Colors.white, paddingVertical: 24, paddingHorizontal: 20 }}>
              <TouchableOpacity
                disabled={!editing}
                onPress={choosePicture}
                accessibilityRole="button"
                accessibilityLabel="Change channel picture"
                activeOpacity={0.8}
              >
                <ChannelAvatar uri={shownAvatar} name={shownName || channel.name} size={104} marginRight={0} />
                {editing && (
                  <View style={{ position: 'absolute', right: 0, bottom: 0, width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Colors.white }}>
                    <Camera size={16} color="#FFFFFF" />
                  </View>
                )}
              </TouchableOpacity>
              {editing && (!!picture || (!!channel.avatar && !removePicture)) && (
                <TouchableOpacity onPress={() => { setPicture(null); setRemovePicture(true); }} accessibilityRole="button" style={{ marginTop: 12 }}>
                  <Text style={{ color: Colors.error, fontSize: 13 }} className="font-sans font-medium">Remove picture</Text>
                </TouchableOpacity>
              )}
              {!editing && (
                <>
                  <Text style={{ fontSize: 22, color: Colors.textBody, marginTop: 14, textAlign: 'center' }} className="font-sans font-bold">{channel.name}</Text>
                  <Text style={{ fontSize: 13, color: Colors.textMuted, marginTop: 4 }} className="font-sans">{followers ? `Channel · ${followers}` : 'Channel'}</Text>
                </>
              )}
            </View>

            {editing ? (
              <View style={{ backgroundColor: Colors.white, marginTop: 10, padding: 20 }}>
                <Text style={{ fontSize: 12, color: Colors.textMuted, marginBottom: 6 }} className="font-sans">Channel name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  maxLength={NAME_MAX}
                  placeholder="Channel name"
                  placeholderTextColor={Colors.textPlaceholder}
                  accessibilityLabel="Channel name"
                  style={{ borderBottomWidth: 1.5, borderBottomColor: Colors.primary, fontSize: 16, color: Colors.textBody, paddingVertical: 8 }}
                />
                <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 22, marginBottom: 6 }} className="font-sans">Description</Text>
                <TextInput
                  value={bio}
                  onChangeText={setBio}
                  maxLength={BIO_MAX}
                  multiline
                  placeholder="What is this channel about?"
                  placeholderTextColor={Colors.textPlaceholder}
                  accessibilityLabel="Channel description"
                  style={{ borderBottomWidth: 1.5, borderBottomColor: Colors.primary, fontSize: 15, lineHeight: 21, color: Colors.textBody, paddingVertical: 8, minHeight: 90, textAlignVertical: 'top' }}
                />
                <Text style={{ fontSize: 11, color: Colors.textMuted, alignSelf: 'flex-end', marginTop: 4 }} className="font-sans">{bio.length}/{BIO_MAX}</Text>
              </View>
            ) : (
              <View style={{ backgroundColor: Colors.white, marginTop: 10, padding: 20 }}>
                <Text style={{ fontSize: 12, color: Colors.textMuted, marginBottom: 6 }} className="font-sans">Description</Text>
                <Text style={{ fontSize: 15, lineHeight: 22, color: channel.bio ? Colors.textBody : Colors.textMuted }} className="font-sans">
                  {channel.bio || (canEdit ? 'No description yet. Tap Edit to add one.' : 'No description.')}
                </Text>
                {!!channel.category && (
                  <>
                    <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 18, marginBottom: 6 }} className="font-sans">Category</Text>
                    <Text style={{ fontSize: 15, color: Colors.textBody }} className="font-sans">{channel.category}</Text>
                  </>
                )}
              </View>
            )}
            {canEdit && !editing && (
              <View style={{ backgroundColor: Colors.white, marginTop: 10, padding: 20 }}>
                <Text style={{ fontSize: 12, color: Colors.textMuted, marginBottom: 10 }} className="font-sans">Channel settings</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, color: Colors.textBody }} className="font-sans">Allow members to reply</Text>
                    <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 2 }} className="font-sans">Applies to new posts. You can still change it on a single post.</Text>
                  </View>
                  <Switch
                    value={channel.membersCanReply !== false}
                    onValueChange={toggleReplies}
                    trackColor={{ false: Colors.borderInput, true: Colors.primary }}
                    thumbColor={Colors.white}
                    accessibilityLabel="Allow members to reply"
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}
