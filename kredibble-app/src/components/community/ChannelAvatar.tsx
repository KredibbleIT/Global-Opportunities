import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Colors } from '../../constants/design';

/** A channel's round picture, or its first letter when it has none (or the picture does not load). */
export function ChannelAvatar({ uri, name, size, marginRight = 12 }: { uri?: string; name?: string; size: number; marginRight?: number }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: size / 2, marginRight, backgroundColor: Colors.bgAlt }}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, marginRight, backgroundColor: Colors.primaryTransparent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: Colors.primary }}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}
