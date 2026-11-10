import '@/lib/polyfills';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AccountSync } from '@/components/account-sync';
import { HealthSync } from '@/components/health-sync';
import { Reminders } from '@/components/reminders';
import { RestEnd } from '@/components/rest-bar';
import { WatchSync } from '@/components/watch-sync';
import { WidgetSync } from '@/components/widget-sync';
import { accents } from '@/constants/accents';
import { AccentProvider, hex, radius, useColors } from '@/constants/theme';
import { migrate } from '@/db/migrations';
import { useSettings } from '@/db/use-query';
import { setRestCountdownColor } from '@/lib/rest-countdown';
import { scheduleWaterReminders } from '@/lib/water-reminders';

SplashScreen.preventAutoHideAsync();

// A widget opens the workout straight away: this puts the tabs beneath it to close back to.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* The finish screen sets light content; this restores the default when it closes. */}
      <StatusBar style="auto" />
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

/** Holds the splash until the accent is known, so the app never opens in the wrong colour. */
function Accented() {
  const settings = useSettings();
  const accent = settings?.accent;

  useEffect(() => {
    if (!accent) return;
    SplashScreen.hideAsync();
    setRestCountdownColor(accents[accent].light);
  }, [accent]);

  if (!settings) return null;
  return (
    <AccentProvider value={settings.accent}>
      {/* SQLiteProvider never re-renders its children, so the stack reads the scheme itself. */}
      <RootStack onboarded={settings.onboarded} />
      <RestEnd />
      <WidgetSync />
      <AccountSync />
      <Reminders />
      {process.env.EXPO_OS === 'android' && <HealthSync />}
      {process.env.EXPO_OS === 'android' && <WatchSync />}
    </AccentProvider>
  );
}

function RootStack({ onboarded }: { onboarded: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = hex[scheme];
  const { accent } = useColors();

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
            options={{ headerShown: false, presentation: 'card', animation: 'default', gestureEnabled: false }}
          />
        </Stack.Protected>
        {/* Everything else waits, or the router would land on the first screen it could find. */}
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, presentation: 'card', animation: 'default' }} />
          <Stack.Screen
            name="exercise/[id]"
            options={{ presentation: 'card', animation: 'ios_from_right', headerBackButtonDisplayMode: 'minimal' }}
          />
          <Stack.Screen
            name="history/[id]"
            options={{ presentation: 'card', animation: 'ios_from_right', headerBackButtonDisplayMode: 'minimal' }}
          />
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
          <Stack.Screen name="schedule" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="start" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="template/[id]" />
          <Stack.Screen name="template-reorder" options={{ title: 'Reorder Templates' }} />
          {/* Its header comes with its data; until then the default back arrow would flash. */}
          <Stack.Screen
            name="workout"
            options={{
              title: '',
              headerBackVisible: false,
              // Minimizing tucks the page down into the bar it opened from.
              animation: process.env.EXPO_OS === 'android' ? 'slide_from_bottom' : 'default',
            }}
          />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
