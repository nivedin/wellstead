import '@/lib/polyfills';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { aboutClient } from '@/components/about-client';
import { AccountSync } from '@/components/account-sync';
import { CardSync } from '@/components/card-sync';
import { ClientsTraining } from '@/components/clients/training';
import { Density } from '@/components/density';
import { screenListeners, useGliding } from '@/components/glide/glide';
import { GlideLayer } from '@/components/glide/layer';
import { HealthSync } from '@/components/health-sync';
import { HoldEnd } from '@/components/hold-end';
import { Arrival, arrive, landed, useArriving } from '@/components/onboarding/arrival';
import { PlusPurchases } from '@/components/plus-purchases';
import { Reminders } from '@/components/reminders';
import { RestEnd } from '@/components/rest-bar';
import { covers } from '@/components/tabs/seen';
import { VoiceHeard, VoiceLogging } from '@/components/voice-logging';
import { WatchSync } from '@/components/watch-sync';
import { WidgetSync } from '@/components/widget-sync';
import { AccentProvider, hex, spacing, useColors } from '@/constants/theme';
import { migrate } from '@/db/migrations';
import { useSettings } from '@/db/use-query';
import { opensAsSheet } from '@/lib/sheet-route';
import { setUpSounds } from '@/lib/sounds';
import { liftSplash, splashUp } from '@/lib/splash';
import { canBuy } from '@/lib/store';
import { Trainer } from '@/lib/trainer';

SplashScreen.preventAutoHideAsync();
// iOS cuts from the splash screen without it; Android's already fades.
SplashScreen.setOptions({ fade: true });
// Before anything plays or listens.
setUpSounds();
// With the app open it says itself what they'd say.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// A widget opens the workout straight away: this puts the tabs beneath it to close back to.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* On the splash's colour, through the migrations and the settings' load it's held for. */}
      <StatusBar style="light" />
      <SQLiteProvider databaseName="dailygoals.db" options={{ enableChangeListener: true }} onInit={migrate}>
        <Accented />
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

/**
 * What shows when a screen throws while drawing, instead of the app closing. The error's first line
 * is on it, so a screenshot says what broke.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const c = useColors();

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <View style={[styles.failed, { backgroundColor: c.background }]}>
      <StatusBar style="auto" />
      <Text selectable numberOfLines={4} style={[styles.failure, { color: c.textSecondary }]}>
        {String(error).split('\n')[0]}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={({ pressed }) => [styles.retry, { backgroundColor: c.text, opacity: pressed ? 0.6 : 1 }]}>
        <Text style={[styles.retryLabel, { color: c.background }]}>Try Again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Holds the splash until the accent is known, so the app never opens in the wrong colour. Onboarding
 * holds it a little longer, and lifts it itself: its first screen opens out of the splash's mark.
 */
function Accented() {
  const settings = useSettings();
  const onboarded = settings?.onboarded;

  useEffect(() => {
    if (onboarded) liftSplash();
  }, [onboarded]);

  if (!settings) return null;
  return (
    <AccentProvider value={settings.accent}>
      {/* The app's own default, under any screen's that comes later: onboarding's, the finish screen's. */}
      <StatusBar style={settings.onboarded ? 'auto' : 'light'} />
      <Trainer value={settings.trainer}>
        <Home onboarded={settings.onboarded} />
        <ClientsTraining />
      </Trainer>
      <VoiceHeard />
      <RestEnd />
      <HoldEnd />
      <VoiceLogging />
      <WidgetSync />
      <AccountSync />
      <Reminders />
      {process.env.EXPO_OS === 'android' && <Density />}
      {process.env.EXPO_OS !== 'web' && <HealthSync />}
      {process.env.EXPO_OS !== 'web' && <WatchSync />}
      {process.env.EXPO_OS !== 'web' && <CardSync />}
      {process.env.EXPO_OS !== 'web' && <PlusPurchases />}
    </AccentProvider>
  );
}

/** The way home stays covered till Today is drawn under it: till frames have come on time for so long. It never waits longer than the last. */
const ON_TIME = 34;
const EVEN = 200;
const LONGEST = 2000;

/**
 * The stack, and the way home from onboarding. Onboarding's last picture comes closer, and Today's fades in over it
 * here; the tabs take onboarding's place underneath, and it fades off them.
 */
function Home({ onboarded }: { onboarded: boolean }) {
  const [home, setHome] = useState(onboarded);
  const [lifting, setLifting] = useState(false);
  const arriving = useArriving();
  const cover = useSharedValue(0);
  // Signed out, which clears the phone: straight back to onboarding.
  if (!onboarded && home) setHome(false);
  const covering = onboarded && !home;

  useEffect(() => {
    if (!covering) return;
    const swap = () => {
      setHome(true);
      setLifting(true);
    };
    // Fades, with Reduce Motion too: nothing moves.
    cover.set(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(swap)));
  }, [covering, cover]);

  const lifted = () => {
    setLifting(false);
    arrive(null);
  };
  /** How long frames have come on time, in ms, and then that it's on its way. */
  const even = useSharedValue(0);
  // Its fade would jump over whatever holds a frame up.
  const lift = useFrameCallback(({ timeSincePreviousFrame, timeSinceFirstFrame }) => {
    const before = even.get();
    if (before === Infinity) return;
    const gap = timeSincePreviousFrame ?? ON_TIME;
    const now = landed.get() && gap < ON_TIME ? before + gap : 0;
    const goes = now > EVEN || timeSinceFirstFrame > LONGEST;
    even.set(goes ? Infinity : now);
    if (!goes) return;
    cover.set(
      withTiming(0, { duration: 450, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.Never }, () =>
        scheduleOnRN(lifted),
      ),
    );
  }, false);
  useEffect(() => {
    if (!lifting) return;
    even.set(0);
    lift.setActive(true);
    return () => lift.setActive(false);
  }, [lifting, lift, even]);

  const coverStyle = useAnimatedStyle(() => covers(cover.get()));

  return (
    <>
      {/* SQLiteProvider never re-renders its children, so the stack reads the scheme itself. */}
      <RootStack onboarded={home} />
      <GlideLayer />
      {/* There, unseen, from when onboarding sets off, so it's drawn by the time it's wanted. */}
      {arriving && (!home || lifting) && (
        <Animated.View
          // As one: Android would fade the page and the picture on it each on its own, and the picture would pale.
          needsOffscreenAlphaCompositing
          pointerEvents={covering || lifting ? 'auto' : 'none'}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, coverStyle]}>
          <Arrival shot={arriving} />
        </Animated.View>
      )}
    </>
  );
}

/** Before iOS 27 it's behind the clock whenever a sheet is up, and the clock is white then: there it stays black. */
const SHOWS_WINDOW = process.env.EXPO_OS === 'android' || parseInt(String(Platform.Version), 10) >= 27;

function RootStack({ onboarded }: { onboarded: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = hex[scheme];
  const { accent } = useColors();
  // What glides over the pages is the transition: they change at once under it.
  const gliding = useGliding();
  const under = gliding ? ({ animation: 'none' } as const) : undefined;
  const pushed = { ...page, ...under };

  useEffect(() => {
    // The window shows through as one screen fades into another: Android's has the splash's colour, iOS's is black.
    if (onboarded && SHOWS_WINDOW) SystemUI.setBackgroundColorAsync(c.background).catch(() => {});
  }, [onboarded, c.background]);

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: accent,
          background: c.background,
          card: c.surface,
          text: c.text,
          border: c.separator,
        },
      }}>
      <Stack
        screenLayout={aboutClient}
        screenListeners={screenListeners}
        screenOptions={{
          presentation: 'modal',
          // iOS has its native sheet, whose animation can't be changed.
          animation: process.env.EXPO_OS === 'android' ? 'fade_from_bottom' : 'default',
          headerShadowVisible: false,
          headerTintColor: accent,
          headerTitleStyle: { color: c.text },
          headerStyle: { backgroundColor: c.background },
          contentStyle: { backgroundColor: c.background },
        }}>
        {/* A one-way door: once onboarded it's gone, and back can't reach it. */}
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen
            name="onboarding"
            options={{
              headerShown: false,
              presentation: 'card',
              // Under the splash screen it's there at once: Android would have it slide in, and be seen to.
              animation: splashUp() ? 'none' : 'default',
              gestureEnabled: false,
              // Over the splash it holds, and its first screen, which is always dark. iOS takes the style from the screen.
              statusBarStyle: process.env.EXPO_OS === 'ios' ? 'light' : undefined,
            }}
          />
        </Stack.Protected>
        {/* Gone again as soon as it's there. */}
        <Stack.Screen name="+not-found" options={{ headerShown: false, presentation: 'card', animation: 'none' }} />
        {/* Everything else waits, or the router would land on the first screen it could find. */}
        <Stack.Protected guard={onboarded}>
          {/* It takes onboarding's place unseen, under the picture that `Home` holds over them both. */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false, presentation: 'card', animation: 'none' }} />
          {/* Pages, or sheets when opened over the workout's sheet on iOS: see `src/lib/sheet-route.ts`. */}
          <Stack.Screen
            name="exercise/[id]"
            options={({ route }) => ({
              ...opened(route),
              ...under,
              // Back from anywhere on the page, as iOS 26 has it, would take the chart's and the body's drags.
              fullScreenGestureEnabled: false,
            })}
          />
          <Stack.Screen
            name="history/[id]"
            options={({ route }) => ({ ...opened(route), ...under, fullScreenGestureEnabled: false })}
          />
          <Stack.Screen name="exercise-sessions/[id]" options={({ route }) => ({ ...opened(route), ...under })} />
          <Stack.Screen name="streak" options={({ route }) => ({ ...opened(route), ...under })} />
          {/* The drags of its body and its lines are along the page too. */}
          <Stack.Screen name="profile/index" options={{ ...pushed, fullScreenGestureEnabled: false }} />
          <Stack.Screen name="profile/calendar" options={pushed} />
          <Stack.Screen name="interval" options={bare} />
          <Stack.Screen
            name="workout-finish"
            options={{
              headerShown: false,
              presentation: 'fullScreenModal',
              animation: 'fade',
              gestureEnabled: false,
              ...under,
            }}
          />
          {/* Follows it, over it, when the workout finished the week. */}
          <Stack.Screen
            name="week-complete"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
          />
          <Stack.Screen
            name="workout-body"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Stack.Screen
            name="workout-review"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Stack.Screen
            name="workout-share"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Stack.Screen name="folder" options={named} />
          <Stack.Screen name="client" options={named} />
          {/* Over whatever's open: the question at night can be answered from anywhere, and Settings opens it too. */}
          <Stack.Screen name="protein" options={counted} />
          <Stack.Screen name="water" options={counted} />
          <Stack.Screen name="steps" options={counted} />
          <Stack.Screen name="weight" options={counted} />
          <Stack.Screen name="exercise-new" options={bare} />
          <Stack.Screen name="exercise-picker" options={bare} />
          <Stack.Screen name="import" options={bare} />
          <Stack.Screen name="paste" options={bare} />
          {/* Always dark, over whatever opened it; closed only by its own buttons. Only where Plus is sold. */}
          <Stack.Protected guard={canBuy}>
            <Stack.Screen
              name="plus"
              options={{
                headerShown: false,
                presentation: 'fullScreenModal',
                gestureEnabled: false,
                statusBarStyle: process.env.EXPO_OS === 'ios' ? 'light' : undefined,
              }}
            />
          </Stack.Protected>
          <Stack.Screen name="program" options={bare} />
          {/* Its own bar: the pages it has, and a way out. */}
          <Stack.Screen
            name="review"
            options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }}
          />
          <Stack.Screen name="schedule" options={bare} />
          <Stack.Screen name="settings" options={bare} />
          <Stack.Screen name="ai-settings" options={bare} />
          <Stack.Screen name="photo" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="start" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="template/[id]" options={bare} />
          <Stack.Screen name="template-reorder" options={bare} />
          {/* The one in progress has the whole screen, a finished one a sheet. Either has a header of its own. */}
          <Stack.Screen
            name="workout"
            options={({ route }) => {
              const { id, count } = (route.params ?? {}) as { id?: string; count?: string };
              return {
                headerShown: false,
                // A start comes out of the dark. Minimizing tucks the page down into the bar it opened from.
                animation: count ? 'fade' : process.env.EXPO_OS === 'android' ? 'slide_from_bottom' : 'default',
                ...(!id && { presentation: 'fullScreenModal' }),
                ...under,
              };
            }}
          />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

/** A page pushed over the tabs. */
const page = { headerShown: false, presentation: 'card', animation: 'ios_from_right' } as const;

/** Something's name, in a sheet as high as that takes. */
const named = {
  // Said here, not by the page: a sheet that loses its header once it's up is mounted afresh, or keeps it.
  headerShown: false,
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetCornerRadius: 36,
} as const;

/** What's counted each day, over whatever was open and all of the screen. */
const counted = {
  headerShown: false,
  presentation: 'fullScreenModal',
  animation: process.env.EXPO_OS === 'android' ? 'slide_from_bottom' : 'default',
} as const;

/** A page over what was open, a sheet on iOS. It has its own bar. */
const bare = { headerShown: false } as const;

/** One that has its own bar, and over the workout's sheet on iOS is one too. */
const opened = (route: { params?: object }) =>
  opensAsSheet(route) ? ({ headerShown: false, presentation: 'modal' } as const) : page;

const styles = StyleSheet.create({
  failed: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  failure: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
  retry: {
    minHeight: 64,
    minWidth: 200,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  retryLabel: { fontSize: 21, fontWeight: '700' },
});
