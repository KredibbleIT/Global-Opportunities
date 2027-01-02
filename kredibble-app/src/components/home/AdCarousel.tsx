import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { ADS, type Ad } from '../../constants/ads';
import { Colors, Radius } from '../../constants/design';
import { adsFor, nextSlide, slideAt, type AdAudience } from '../../lib/ads';
import { getMyAmbassadorStatus, getMyExpertState } from '../../lib/api';

/** The same shape as the picture on a listing page (350 x 188). */
const ASPECT_RATIO = 350 / 188;
const ADVANCE_EVERY_MS = 6000;
/** Dark behind the words on the left, clear over the people on the right. */
const PHOTO_FADE = ['rgba(42, 14, 59, 0.97)', 'rgba(42, 14, 59, 0.8)', 'rgba(42, 14, 59, 0)'] as const;
const PHOTO_FADE_STOPS = [0, 0.42, 0.78] as const;

/** Looks like a button, but the whole ad is the button: a second one inside it would be read out twice. */
const AdButton = ({ label, light }: { label: string; light: boolean }) => (
  <View style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingHorizontal: 16, borderRadius: Radius.pill, backgroundColor: light ? Colors.white : Colors.primary }}>
    <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 13, lineHeight: 18, fontWeight: '600', color: light ? Colors.primaryDark : Colors.white }} className="font-sans">{label}</Text>
  </View>
);

const AdSlide = ({ ad, width, height, onPress }: { ad: Ad; width: number; height: number; onPress: () => void }) => (
  <TouchableOpacity
    testID={`ad-${ad.id}`}
    activeOpacity={0.9}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${ad.title}. ${ad.text}. ${ad.button}`}
    style={{ width, height, borderRadius: Radius.card, overflow: 'hidden', backgroundColor: Colors.primaryDark }}
  >
    <Image source={ad.image} style={{ position: 'absolute', left: 0, top: 0, width, height }} resizeMode="cover" accessibilityIgnoresInvertColors />
    {ad.layout === 'photo' ? (
      <>
        <LinearGradient colors={PHOTO_FADE} locations={PHOTO_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        <View style={{ flex: 1, width: '50%', justifyContent: 'center', paddingLeft: 16, gap: 4 }}>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ fontSize: 20, lineHeight: 26, color: Colors.white }} className="font-heading font-bold">{ad.title}</Text>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ fontSize: 14, lineHeight: 20, color: Colors.white, marginBottom: 6 }} className="font-sans">{ad.text}</Text>
          <AdButton label={ad.button} light />
        </View>
      </>
    ) : (
      <>
        {/* The empty places in the artwork: under the logos on the right, and under the big "101" on the left. */}
        <Text
          numberOfLines={2}
          maxFontSizeMultiplier={1.2}
          style={{ position: 'absolute', left: '45.7%', right: 12, top: '24%', fontSize: 15, lineHeight: 20, color: Colors.primaryDark }}
          className="font-heading font-semibold"
        >
          {ad.text}
        </Text>
        <View style={{ position: 'absolute', left: 12, bottom: 16 }}><AdButton label={ad.button} light={false} /></View>
      </>
    )}
  </TouchableOpacity>
);

/**
 * The ads under the search box on Home. It moves on by itself every few seconds, until the person touches it; it stays still when the phone asks for
 * less motion, when a screen reader is on, and while another screen is open. One ad shows no dots; no ads show nothing.
 */
export function AdCarousel() {
  const router = useRouter();
  const window = useWindowDimensions();
  const width = window.width - 40;
  const height = Math.round(width / ASPECT_RATIO);
  const scroller = useRef<ScrollView>(null);
  const [audience, setAudience] = useState<AdAudience>({});
  const [current, setCurrent] = useState(0);
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  // Still until the phone has said that motion is fine.
  const [keepStill, setKeepStill] = useState(true);
  const ads = adsFor(ADS, audience);
  const count = ads.length;

  useEffect(() => {
    let active = true;
    Promise.all([AccessibilityInfo.isReduceMotionEnabled(), AccessibilityInfo.isScreenReaderEnabled()])
      .then(([lessMotion, screenReader]) => { if (active) setKeepStill(lessMotion || screenReader); })
      .catch(() => { /* stays still */ });
    return () => { active = false; };
  }, []);

  // Read again each time Home comes back: the person may just have applied. Each answer stands alone, so one failing does not hide the other's ad.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setFocused(true);
      getMyAmbassadorStatus()
        .then((mine) => { if (active) setAudience((known) => ({ ...known, ambassadorSettled: mine.isAmbassador || mine.request?.status === 'pending' })); })
        .catch(() => { /* the invitation stays hidden */ });
      getMyExpertState()
        .then((mine) => { if (active) setAudience((known) => ({ ...known, expertSettled: mine.status === 'approved' || mine.status === 'pending' })); })
        .catch(() => { /* the invitation stays hidden */ });
      return () => {
        active = false;
        setFocused(false);
      };
    }, []),
  );

  const moves = focused && !touched && !keepStill && count > 1;
  useEffect(() => {
    if (!moves) return;
    const timer = setTimeout(() => {
      const next = nextSlide(current, count);
      scroller.current?.scrollTo({ x: next * width, animated: true });
      setCurrent(next);
    }, ADVANCE_EVERY_MS);
    return () => clearTimeout(timer);
  }, [moves, current, count, width]);

  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => setCurrent(slideAt(event.nativeEvent.contentOffset.x, width, count));

  if (count === 0) return null;
  return (
    <View style={{ marginBottom: 16 }}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => setTouched(true)}
        onMomentumScrollEnd={settle}
        style={{ width, height, borderRadius: Radius.card }}
      >
        {ads.map((ad) => <AdSlide key={ad.id} ad={ad} width={width} height={height} onPress={() => router.push(ad.route as never)} />)}
      </ScrollView>
      {count > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 12 }} accessible={false} importantForAccessibility="no-hide-descendants">
          {ads.map((ad, index) => (
            <View key={ad.id} style={{ width: index === current ? 20 : 8, height: 8, borderRadius: 4, backgroundColor: index === current ? Colors.primary : Colors.purple200 }} />
          ))}
        </View>
      )}
    </View>
  );
}
