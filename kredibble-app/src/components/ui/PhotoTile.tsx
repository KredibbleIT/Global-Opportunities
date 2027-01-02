import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Radius } from '../../constants/design';

/** Clear at the top so the faces show, dark purple at the bottom so white words can be read on any photo. */
const FADE = ['rgba(42, 14, 59, 0.05)', 'rgba(42, 14, 59, 0.5)', 'rgba(42, 14, 59, 0.94)'] as const;
const FADE_STOPS = [0.2, 0.6, 1] as const;

type PhotoTileProps = {
  title: string;
  /** A second line, such as the number of listings. */
  detail?: string;
  photo: ImageSourcePropType;
  height?: number;
  onPress: () => void;
};

/** A way into a part of the app: a real photo with its name on it. It fills the width its row gives it. */
export function PhotoTile({ title, detail, photo, height = 128, onPress }: PhotoTileProps) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      style={{ flex: 1, height, borderRadius: Radius.card, overflow: 'hidden', backgroundColor: Colors.primaryDark }}
    >
      {/* A bundled image keeps its own size unless it is given one, so absoluteFill alone is not enough. */}
      <Image source={photo} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
      <LinearGradient colors={FADE} locations={FADE_STOPS} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 12 }}>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.5} style={{ color: Colors.white, fontSize: 15, lineHeight: 20, fontWeight: '600' }} className="font-sans">{title}</Text>
        {!!detail && <Text numberOfLines={1} maxFontSizeMultiplier={1.5} style={{ color: Colors.white, fontSize: 13, lineHeight: 18, marginTop: 2 }} className="font-sans">{detail}</Text>}
      </View>
    </TouchableOpacity>
  );
}
