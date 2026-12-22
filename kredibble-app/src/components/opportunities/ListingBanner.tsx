import { ReactNode, useState } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

/** The wide picture at the top of an event. Without a picture (or when it cannot be loaded) it shows its children on the banner's colour. */
export function ListingBanner({ uri, style, children }: { uri?: string | null; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  // The address that failed, not a flag, so a banner that gets another event's picture tries again.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showsPicture = !!uri && uri !== failedUri;
  return (
    <View style={style}>
      {showsPicture ? (
        <Image source={{ uri }} onError={() => setFailedUri(uri)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        children
      )}
    </View>
  );
}
