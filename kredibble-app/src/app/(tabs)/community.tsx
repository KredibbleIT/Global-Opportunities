import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Image, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, X, Plus, ImagePlus } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Colors, FontSize, FontWeight, Radius } from '../../constants/design';
import { authStore } from '../../constants/authStore';
import { getChannels, createChannel, joinChannel, uploadFile } from '../../lib/api';
import { pickImage } from '../../lib/file-picker';
import { useToast } from '../../components/ui/ToastProvider';
import { useChannelRemoved } from '../../lib/useChannelRemoved';
import { ChannelFindRow, ChannelListRow } from '../../components/community/ChannelRows';
import { LoadFailed } from '../../components/ui/LoadFailed';

// ─── Logo ─────────────────────────────────────────────────────────────────────
const LogoSVG = () => (
  <Image
    source={require('../../../assets/images/logo.png')}
    style={{ width: 40, height: 40, borderRadius: 20 }}
    resizeMode="contain"
  />
);

// ─── Channel picture ──────────────────────────────────────────────────────────
// The picture the channel's creator added; a channel without one shows a coloured circle with its first letter.
/** Newest post first; channels with no post yet keep their order after the others. */
const sortNewestFirst = (list: any[]) => [...list].sort((x, y) => String(y.lastMessageAt || '').localeCompare(String(x.lastMessageAt || '')));

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function CommunityScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const [role, setRole] = useState(authStore.role);
  
  // Seeker states
  const [channels, setChannels] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Hirer states
  const [hirerTab, setHirerTab] = useState<'discover' | 'managed'>('managed');
  
  // Create Channel Modal state
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelCategory, setNewChannelCategory] = useState('');
  const [newChannelBio, setNewChannelBio] = useState('');
  const [newChannelImage, setNewChannelImage] = useState<{ uri: string; name: string; mimeType?: string } | null>(null);
  const [creating, setCreating] = useState(false);

  // Subscribe to auth store updates & fetch initial data
  useEffect(() => {
    // State is initialised from authStore; the subscription keeps it in sync.
    const unsubAuth = authStore.subscribe(() => {
      setRole(authStore.role);
    });

    return () => {
      unsubAuth();
    };
  }, []);

  const loadChannels = useCallback(() => {
    getChannels()
      .then((data) => {
        setChannels(data);
        setLoadFailed(false);
      })
      .catch((e) => {
        console.error('Failed to fetch channels:', e);
        setLoadFailed(true);
      })
      .finally(() => setIsLoading(false));
  }, []);

  // An admin deleted a channel: it leaves the list now, without waiting for a refresh.
  useChannelRemoved((removedId) => setChannels((previous) => previous.filter((channel) => String(channel.id) !== removedId)));

  const retry = () => {
    setIsLoading(true);
    loadChannels();
  };
  // Channels already on screen stay there when a refresh fails.
  const showsFailure = loadFailed && !isLoading && channels.length === 0;

  // Reload whenever the tab comes into view, so a channel an admin just added you to shows up straight away.
  useFocusEffect(
    useCallback(() => {
      loadChannels();
    }, [loadChannels]),
  );

  // Following a channel joins it: a public one is joined at once and moves to the top list.
  const handleFollow = async (id: string) => {
    try {
      const result = await joinChannel(id);
      showToast(result.accepted ? 'You joined this channel.' : 'Your request was sent. You will be notified once it is accepted.', 'success');
      loadChannels();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'We could not join this channel. Please try again.', 'error');
    }
  };

  // Every channel opens the same way, as a WhatsApp channel: the posts as bubbles, and a composer for the people who manage it.
  const openChannel = (channel: any) =>
    router.push({ pathname: '/community/chat', params: { id: channel.id, name: channel.name } } as any);

  const handleDismiss = (id: string) => {
    // Local filter out
    setChannels(prev => prev.filter(c => c.id !== id));
  };

  const handleCreateChannel = async () => {
    if (!newChannelName || !newChannelCategory || !newChannelBio) {
      alert('Please fill out all fields.');
      return;
    }
    
    if (creating) return;
    setCreating(true);
    try {
      // The picture is uploaded first; the channel then keeps its address.
      const avatar = newChannelImage ? (await uploadFile(newChannelImage, 'channel-avatars')).url : undefined;
      const newChannel = await createChannel({
        name: newChannelName,
        category: newChannelCategory,
        bio: newChannelBio,
        ...(avatar ? { avatar } : {}),
        followers: '1 member',
        owner: authStore.company?.name || 'Public'
      });

      setChannels([newChannel, ...channels]);
      
      setNewChannelName('');
      setNewChannelCategory('');
      setNewChannelBio('');
      setNewChannelImage(null);
      setCreateModalVisible(false);

      alert(`Success: Community Channel "${newChannelName}" created successfully!`);
    } catch (err) {
      alert(err instanceof Error && err.message ? err.message : 'Failed to create channel.');
    } finally {
      setCreating(false);
    }
  };

  const handlePickChannelImage = async () => {
    try {
      const picked = await pickImage();
      if (picked) setNewChannelImage({ uri: picked.uri, name: picked.name, mimeType: picked.mimeType });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'We could not open your photos.', 'error');
    }
  };

  // Filter channels for Seeker & Hirer Discovery
  const filteredChannels = channels.filter(channel =>
    channel.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const followedChannels = filteredChannels.filter(c => c.followed);
  const recommendedChannels = filteredChannels.filter(c => !c.followed);
  
  // For Hirer managed tab, we just show channels they own (mocked as owner matching company name)
  const myId = authStore.user?.id;
  const managedGroups = channels.filter(c => (myId && String(c.createdBy) === String(myId)) || c.owner === authStore.company?.name || c.id.startsWith('group-'));

  if (role === 'hirer') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right']}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
          <LogoSVG />
          <Text style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1A1A1A', marginRight: 40 }} className="font-sans">
            Community Groups
          </Text>
        </View>

        {/* Tab Selection */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 20, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: '#E5E6F2' }}>
          <TouchableOpacity
            onPress={() => setHirerTab('managed')}
            accessibilityRole="tab"
            accessibilityState={{ selected: hirerTab === 'managed' }}
            style={{ paddingVertical: 12, marginRight: 24, borderBottomWidth: 2, borderBottomColor: hirerTab === 'managed' ? Colors.primary : 'transparent' }}
          >
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: hirerTab === 'managed' ? Colors.primary : Colors.textMuted }} className="font-sans">Managed by Me</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setHirerTab('discover')}
            accessibilityRole="tab"
            accessibilityState={{ selected: hirerTab === 'discover' }}
            style={{ paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: hirerTab === 'discover' ? Colors.primary : 'transparent' }}
          >
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: hirerTab === 'discover' ? Colors.primary : Colors.textMuted }} className="font-sans">Discover All</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          {isLoading && <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 20, marginBottom: 20 }} />}
          {showsFailure && <LoadFailed what="the channels" onRetry={retry} />}
          {hirerTab === 'managed' ? (
            <View>
              {/* Quick Action: Create a Group */}
              <TouchableOpacity
                onPress={() => setCreateModalVisible(true)}
                activeOpacity={0.8}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                  backgroundColor: Colors.primary, borderRadius: 12,
                  paddingVertical: 14, gap: 8, marginBottom: 20,
                }}
              >
                <Plus size={18} color="#FFFFFF" strokeWidth={3} />
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' }} className="font-sans">Create a Channel</Text>
              </TouchableOpacity>

              {/* Managed Groups List */}
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: Colors.textMuted, marginBottom: 12 }} className="font-sans">ACTIVE CHANNELS ({managedGroups.length})</Text>
              
              <View>
                {sortNewestFirst(managedGroups).map(group => (
                  <ChannelListRow key={group.id} channel={group} fallback={group.category} onPress={() => openChannel(group)} />
                ))}
                {!isLoading && !showsFailure && managedGroups.length === 0 && (
                  <Text style={{ fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginTop: 24 }} className="font-sans">You have not created a channel yet.</Text>
                )}
              </View>
            </View>
          ) : (
            <View>
              {/* Discover/Search All Channels */}
              <View
                style={{
                  flexDirection: 'row', alignItems: 'center',
                  backgroundColor: '#FFFFFF', borderRadius: 15,
                  paddingHorizontal: 16, height: 50,
                  marginBottom: 16,
                }}
              >
                <Search size={18} color={Colors.textMuted} style={{ marginRight: 10 }} />
                <TextInput accessibilityLabel="Search channels"
                  placeholder="Search channels..."
                  placeholderTextColor={Colors.textPlaceholder}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={{ flex: 1, fontSize: 14, color: '#1A1A1A', outline: 'none' } as any}
                  className="font-sans"
                />
              </View>

              {followedChannels.length > 0 && (
                <View style={{ marginBottom: 20 }}>
                  <Text style={{ fontSize: 13, fontWeight: 'bold', color: Colors.textMuted, marginBottom: 4 }} className="font-sans">YOUR CHANNELS</Text>
                  {sortNewestFirst(followedChannels).map(channel => (
                    <ChannelListRow key={channel.id} channel={channel} onPress={() => openChannel(channel)} />
                  ))}
                </View>
              )}

              {recommendedChannels.length > 0 && (
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: Colors.textMuted, marginBottom: 4 }} className="font-sans">ALL COMMUNITIES</Text>
              )}
              {recommendedChannels.map(channel => (
                <ChannelFindRow key={channel.id} channel={channel} onFollow={() => handleFollow(channel.id)} />
              ))}
            </View>
          )}
        </ScrollView>

        {/* ─── CREATE CHANNEL MODAL ────────────────────────────────────── */}
        <Modal visible={createModalVisible} animationType="slide" transparent>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '80%' }}>
              
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#1A1A1A' }} className="font-sans">Create a Channel</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => setCreateModalVisible(false)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' }}>
                  <X size={16} color="#1A1A1A" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
                <View style={{ alignItems: 'center' }}>
                  <TouchableOpacity
                    testID="channel-image-picker"
                    accessibilityRole="button"
                    accessibilityLabel={newChannelImage ? 'Change channel picture' : 'Add a channel picture'}
                    onPress={handlePickChannelImage}
                    activeOpacity={0.85}
                    style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: Colors.primaryTransparent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: '#E5E6F2' }}
                  >
                    {newChannelImage ? (
                      <Image source={{ uri: newChannelImage.uri }} style={{ width: 88, height: 88 }} />
                    ) : (
                      <ImagePlus size={28} color={Colors.primary} />
                    )}
                  </TouchableOpacity>
                  <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 8 }} className="font-sans">
                    {newChannelImage ? 'Tap to change the picture' : 'Add a channel picture (optional)'}
                  </Text>
                  {newChannelImage && (
                    <TouchableOpacity onPress={() => setNewChannelImage(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove the picture">
                      <Text style={{ fontSize: 12, color: Colors.primary, fontWeight: '600', marginTop: 4 }} className="font-sans">Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <View>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#4A4D5F', marginBottom: 6 }} className="font-sans">Channel Name</Text>
                  <TextInput accessibilityLabel="Channel Name"
                    placeholder="e.g. Google Tech Circle"
                    placeholderTextColor={Colors.textPlaceholder}
                    value={newChannelName}
                    onChangeText={setNewChannelName}
                    style={{ height: 48, borderWidth: 1, borderColor: '#E5E6F2', borderRadius: 8, paddingHorizontal: 12, fontSize: 14, color: '#1A1A1A', outline: 'none' } as any}
                    className="font-sans"
                  />
                </View>

                <View>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#4A4D5F', marginBottom: 6 }} className="font-sans">Category</Text>
                  <TextInput accessibilityLabel="Category"
                    placeholder="e.g. Coding & Technology"
                    placeholderTextColor={Colors.textPlaceholder}
                    value={newChannelCategory}
                    onChangeText={setNewChannelCategory}
                    style={{ height: 48, borderWidth: 1, borderColor: '#E5E6F2', borderRadius: 8, paddingHorizontal: 12, fontSize: 14, color: '#1A1A1A', outline: 'none' } as any}
                    className="font-sans"
                  />
                </View>

                <View>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#4A4D5F', marginBottom: 6 }} className="font-sans">Description / About Group</Text>
                  <TextInput accessibilityLabel="Description / About Group"
                    placeholder="Provide a description so prospective members know what to expect..."
                    placeholderTextColor={Colors.textPlaceholder}
                    value={newChannelBio}
                    onChangeText={setNewChannelBio}
                    multiline
                    numberOfLines={4}
                    style={{ height: 100, borderWidth: 1, borderColor: '#E5E6F2', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#1A1A1A', textAlignVertical: 'top', outline: 'none' } as any}
                    className="font-sans"
                  />
                </View>

                <TouchableOpacity
                  onPress={handleCreateChannel}
                  disabled={creating}
                  style={{
                    backgroundColor: Colors.primary, borderRadius: 8, height: 48, opacity: creating ? 0.6 : 1,
                    justifyContent: 'center', alignItems: 'center', marginTop: 12,
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' }} className="font-sans">{creating ? 'Creating…' : 'Launch Channel'}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal>

      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 12,
        }}
      >
        <LogoSVG />
        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontSize: FontSize.screenTitle,
            fontWeight: FontWeight.semibold,
            color: Colors.textHeading,
            marginRight: 40,
          }}
          className="font-sans"
        >
          Community
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {isLoading && <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 20, marginBottom: 20 }} />}
        
        {/* Search Bar */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: Colors.white,
            borderRadius: Radius.searchBar,
            paddingHorizontal: 16,
            height: 50,
            marginBottom: 20,
          }}
        >
          <Search size={18} color={Colors.textPlaceholder} style={{ marginRight: 10 }} />
          <TextInput accessibilityLabel="Search"
            placeholder="Search"
            placeholderTextColor={Colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={{
              flex: 1,
              fontSize: 13,
              color: Colors.textBody,
              height: '100%',
              paddingVertical: 0,
            }}
            className="font-sans"
          />
        </View>

        {/* Channels the person follows, newest post first, as on WhatsApp */}
        {followedChannels.length > 0 && (
          <Text style={{ fontSize: 20, fontWeight: FontWeight.bold, color: Colors.textHeading, marginBottom: 6 }} className="font-sans">Channels</Text>
        )}
        <View style={{ marginBottom: 20 }}>
          {sortNewestFirst(followedChannels).map(channel => (
            <ChannelListRow key={channel.id} channel={channel} onPress={() => openChannel(channel)} />
          ))}
        </View>

        {recommendedChannels.length > 0 && (
          <Text style={{ fontSize: 16, fontWeight: FontWeight.semibold, color: Colors.textHeading, marginBottom: 6 }} className="font-sans">
            Find channels to follow
          </Text>
        )}

        {recommendedChannels.length > 0 ? (
          recommendedChannels.map(channel => (
            <ChannelFindRow key={channel.id} channel={channel} onFollow={() => handleFollow(channel.id)} onDismiss={() => handleDismiss(channel.id)} />
          ))
        ) : showsFailure ? (
          <LoadFailed what="the channels" onRetry={retry} />
        ) : followedChannels.length === 0 && !isLoading ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 80 }}>
            <Text style={{ fontSize: 13, color: Colors.textMuted }} className="font-sans">
              No recommended channels available.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
