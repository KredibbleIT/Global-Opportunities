import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, Platform } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Inter_300Light, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  PlusJakartaSans_600SemiBold_Italic,
  PlusJakartaSans_700Bold_Italic,
  PlusJakartaSans_800ExtraBold_Italic,
} from '@expo-google-fonts/plus-jakarta-sans';
import { ToastProvider } from '../components/ui/ToastProvider';
import { Colors } from '../constants/design';
import { installTypography } from '../lib/typography';
import { initMobileErrorTracking, Sentry } from '../lib/sentry';
import { setEmailVerificationHandler, setSessionSavedHandler } from '../lib/api';
import { OfflineBanner } from '../lib/network';
import {
  notificationOpener,
  registerForPushNotificationsAsync,
  setPushRegistrationErrorReporter,
  subscribeToIncomingNotifications,
  subscribeToNotificationTaps,
} from '../lib/notifications';
import { syncNotifications } from '../lib/notificationSync';
import "../global.css";

initMobileErrorTracking();

// Keep the splash screen visible until the fonts are ready (or failed).
SplashScreen.preventAutoHideAsync().catch(() => {});

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_300Light,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    PlusJakartaSans_600SemiBold_Italic,
    PlusJakartaSans_700Bold_Italic,
    PlusJakartaSans_800ExtraBold_Italic,
  });
  const router = useRouter();

  // Fail safe: if loading errors, the app still opens and keeps the system font (installTypography is not called).
  const fontsSettled = fontsLoaded || !!fontError;

  if (fontsLoaded) installTypography();

  useEffect(() => {
    if (fontsSettled) SplashScreen.hideAsync().catch(() => {});
  }, [fontsSettled]);

  useEffect(() => {
    setEmailVerificationHandler(() => {
      router.push('/(auth)/verify-email' as any);
    });
    // SEC-138: register after every sign-in or sign-up. A returning person registers once
    // the launch screen has restored their session (SEC-160): registering here, before that,
    // could re-attach the push token of a session that launch is about to sign out.
    setSessionSavedHandler(() => registerForPushNotificationsAsync());
    // GOD-T77: a phone that cannot set up push is reported, so a broken build can't hide behind a console warning again.
    setPushRegistrationErrorReporter((error) => Sentry.captureException(error, { tags: { area: 'push_registration' } }));
    // Tapping a push opens the list (after the launch screen, if the tap opened the app); a push that arrives while the app
    // is open refreshes it.
    const stopTaps = subscribeToNotificationTaps(() => {
      notificationOpener.tapped(() => router.push('/notifications' as any));
    });
    const stopIncoming = subscribeToIncomingNotifications(() => {
      syncNotifications();
    });
    return () => {
      setEmailVerificationHandler(null);
      setSessionSavedHandler(null);
      setPushRegistrationErrorReporter(null);
      stopTaps();
      stopIncoming();
    };
  }, [router]);

  if (!fontsSettled) return null;

  return (
    <ToastProvider>
      <View style={Platform.OS === 'web' ? { flex: 1, alignItems: 'center', backgroundColor: Colors.bgScreen } : { flex: 1 }}>
        <View style={Platform.OS === 'web' ? { flex: 1, width: '100%', maxWidth: 480, backgroundColor: Colors.bgCard, overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' } : { flex: 1 }}>
        <StatusBar style="dark" />
        <OfflineBanner />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(onboarding)" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
        </Stack>
      </View>
    </View>
    </ToastProvider>
  );
}

export default Sentry.wrap(RootLayout);
