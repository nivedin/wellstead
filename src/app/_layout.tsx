import '@/lib/polyfills';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AccountSync } from '@/components/account-sync';
import { BrandMark } from '@/components/brand-mark';
import { Lights } from '@/components/grainy-gradient';
import { HealthSync } from '@/components/health-sync';
import { PlusPurchases } from '@/components/plus-purchases';
import { Reminders } from '@/components/reminders';
import { RestEnd } from '@/components/rest-bar';
import { VoiceHeard, VoiceLogging } from '@/components/voice-logging';
import { WatchSync } from '@/components/watch-sync';
import { WidgetSync } from '@/components/widget-sync';
import { accents } from '@/constants/accents';
import { AccentProvider, hex, radius, spacing, useColors } from '@/constants/theme';
import { migrate } from '@/db/migrations';
import { useSettings } from '@/db/use-query';
import { setRestCountdownColor } from '@/lib/rest-countdown';
import { opensAsSheet } from '@/lib/sheet-route';
import { setUpSounds } from '@/lib/sounds';
import { liftSplash, splash } from '@/lib/splash';
import { canBuy } from '@/lib/store';
import { scheduleWaterReminders } from '@/lib/water-reminders';

SplashScreen.preventAutoHideAsync();
// iOS cuts from the splash screen without it; Android's already fades.
SplashScreen.setOptions({ fade: true });
// Before anything plays or listens.
setUpSounds();

// A widget opens the workout straight away: this puts the tabs beneath it to close back to.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* On the splash's colour, through the migrations and the settings' load it's held for. */}
      <StatusBar style="light" />
      <SQLiteProvider
        databaseName="dailygoals.db"
        options={{ enableChangeListener: true }}
        onInit={async (db) => {
          await migrate(db);
          scheduleWaterReminders(db);
        }}>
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
        style={({ pressed }) => [styles.retry, { borderColor: c.separator, opacity: pressed ? 0.6 : 1 }]}>
        <Text style={[styles.retryLabel, { color: c.text }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Holds the splash until the accent is known, so the app never opens in the wrong colour. Onboarding
 * holds it a little longer, and lifts it itself: it opens out of the splash's mark.
 */
function Accented() {
  const settings = useSettings();
  const accent = settings?.accent;
  const onboarded = settings?.onboarded;

  useEffect(() => {
    if (accent) setRestCountdownColor(accents[accent].light);
  }, [accent]);

  useEffect(() => {
    if (onboarded) liftSplash();
  }, [onboarded]);

  if (!settings) return null;
  return (
    <AccentProvider value={settings.accent}>
      {/* The app's own default, under any screen's that comes later: onboarding's, the finish screen's. */}
      <StatusBar style="auto" />
      <Home onboarded={settings.onboarded} />
      <VoiceHeard />
      <RestEnd />
      <VoiceLogging />
      <WidgetSync />
      <AccountSync />
      <Reminders />
      {process.env.EXPO_OS !== 'web' && <HealthSync />}
      {process.env.EXPO_OS === 'android' && <WatchSync />}
      {process.env.EXPO_OS === 'ios' && <PlusPurchases />}
    </AccentProvider>
  );
}

/** How long the way home stays covered once the tabs are under it: they take a moment to fill. */
const COVERED = 300;

/**
 * The stack, and the way home from onboarding. Onboarding ends on its mark alone, over the lights;
 * the same comes down over it here, the tabs take onboarding's place underneath, and it lifts off them.
 */
function Home({ onboarded }: { onboarded: boolean }) {
  const [home, setHome] = useState(onboarded);
  const [lifting, setLifting] = useState(false);
  const cover = useSharedValue(0);
  // Pressed down, as onboarding leaves them.
  const pressed = useSharedValue(1);
  // Signed out, which clears the phone: straight back to onboarding.
  if (!onboarded && home) setHome(false);
  const covering = onboarded && !home;

  useEffect(() => {
    if (!covering) return;
    const arrive = () => {
      setHome(true);
      setLifting(true);
    };
    // Fades, with Reduce Motion too: it's the W crossing over, nothing moves.
    cover.set(withTiming(1, { duration: 150, reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(arrive)));
  }, [covering, cover]);

  useEffect(() => {
    if (!lifting) return;
    const lift = setTimeout(() => {
      cover.set(
        withTiming(0, { duration: 450, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.Never }, () =>
          scheduleOnRN(setLifting, false),
        ),
      );
    }, COVERED);
    return () => clearTimeout(lift);
  }, [lifting, cover]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));

  return (
    <>
      {/* SQLiteProvider never re-renders its children, so the stack reads the scheme itself. */}
      <RootStack onboarded={home} />
      {/* There all through onboarding, unseen, so its lights are lit by the time it's wanted. */}
      {(!home || lifting) && (
        <Animated.View
          pointerEvents={covering || lifting ? 'auto' : 'none'}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, styles.cover, coverStyle]}>
          <Lights deep pressed={pressed} still={!covering && !lifting} />
          <BrandMark size={splash.mark} color="#FFFFFF" />
        </Animated.View>
      )}
    </>
  );
}

function RootStack({ onboarded }: { onboarded: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = hex[scheme];
  const { accent } = useColors();

  useEffect(() => {
    // Android's window keeps the splash's colour, which would show through as one screen fades into another.
    if (onboarded && process.env.EXPO_OS === 'android') SystemUI.setBackgroundColorAsync(c.background).catch(() => {});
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
              animation: 'default',
              gestureEnabled: false,
              // On the gradient throughout, and over the splash it holds. iOS takes the style from the screen.
              statusBarStyle: process.env.EXPO_OS === 'ios' ? 'light' : undefined,
            }}
          />
        </Stack.Protected>
        {/* Everything else waits, or the router would land on the first screen it could find. */}
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, presentation: 'card', animation: 'default' }} />
          {/* Pages, or sheets when opened over the workout's sheet on iOS: see `src/lib/sheet-route.ts`. */}
          <Stack.Screen
            name="exercise/[id]"
            options={({ route }) => ({
              ...(opensAsSheet(route) ? { presentation: 'modal' } : page),
              // Back from anywhere on the page, as iOS 26 has it, would take the chart's and the body's drags.
              fullScreenGestureEnabled: false,
            })}
          />
          <Stack.Screen
            name="history/[id]"
            options={({ route }) => (opensAsSheet(route) ? { presentation: 'modal' } : page)}
          />
          <Stack.Screen
            name="exercise-sessions/[id]"
            options={({ route }) => (opensAsSheet(route) ? { presentation: 'modal' } : page)}
          />
          <Stack.Screen name="streak" options={page} />
          <Stack.Screen name="interval" options={{ title: 'Interval Timer' }} />
          <Stack.Screen
            name="workout-finish"
            options={{
              headerShown: false,
              presentation: 'fullScreenModal',
              animation: 'fade',
              gestureEnabled: false,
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
          <Stack.Screen
            name="folder"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: 'fitToContents',
              sheetCornerRadius: radius.sheet,
            }}
          />
          <Stack.Screen name="exercise-new" />
          <Stack.Screen name="exercise-picker" />
          <Stack.Screen name="import" />
          <Stack.Screen name="paste" />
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
          <Stack.Screen name="program" />
          {/* Its own bar: the pages it has, and a way out. */}
          <Stack.Screen
            name="review"
            options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }}
          />
          <Stack.Screen name="ai-settings" />
          <Stack.Screen name="photo" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="schedule" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="start" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="template/[id]" />
          <Stack.Screen name="template-reorder" options={{ title: 'Reorder Templates' }} />
          {/* The one in progress has the whole screen, a finished one a sheet. Either has a header of its own. */}
          <Stack.Screen
            name="workout"
            options={({ route }) => ({
              headerShown: false,
              // Minimizing tucks the page down into the bar it opened from.
              animation: process.env.EXPO_OS === 'android' ? 'slide_from_bottom' : 'default',
              ...(!(route.params as { id?: string } | undefined)?.id && { presentation: 'fullScreenModal' }),
            })}
          />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

/** A page pushed over the tabs. */
const page = {
  presentation: 'card',
  animation: 'ios_from_right',
  headerBackButtonDisplayMode: 'minimal',
} as const;

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center' },
  failed: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  failure: { fontSize: 13, textAlign: 'center' },
  retry: {
    borderWidth: 1,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  retryLabel: { fontSize: 17, fontWeight: '600' },
});
