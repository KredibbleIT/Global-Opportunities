import { useState } from 'react';
import { Image, StyleProp, Text, View, ViewStyle } from 'react-native';
import { Colors } from '../../constants/design';

type ListingTileProps = {
  /** The listing's picture; without one (or when it cannot be loaded) the tile shows the letter. */
  uri?: string | null;
  initial?: string;
  color?: string;
  size: number;
  radius: number;
  fontSize: number;
  /** "cover" fills the tile (list cards); "contain" shows the whole picture (logos on detail pages). */
  fit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
};

/** The square at the start of a listing: its picture, or the organisation's first letter on a coloured tile. */
export function ListingTile({ uri, initial, color = Colors.primary, size, radius, fontSize, fit = 'cover', style }: ListingTileProps) {
  // The address that failed, not a flag, so a tile that gets another listing's picture tries again.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showsPicture = !!uri && uri !== failedUri;
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: radius, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: showsPicture ? '#FFFFFF' : color },
        style,
      ]}
    >
      {showsPicture ? (
        <Image source={{ uri }} onError={() => setFailedUri(uri)} style={{ width: size, height: size }} resizeMode={fit} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={{ color: '#FFFFFF', fontSize, fontWeight: 'bold' }}>{initial}</Text>
      )}
    </View>
  );
}
