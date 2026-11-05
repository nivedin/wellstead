import '@/lib/polyfills';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { accents } from '@/constants/accents';
import { AccentProvider, hex, radius, useColors } from '@/constants/theme';
import { migrate } from '@/db/migrations';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { setRestCountdownColor } from '@/lib/rest-countdown';
import { scheduleWaterReminders } from '@/lib/water-reminders';

SplashScreen.preventAutoHideAsync();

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
  const settings = useQuery(getSettings, []);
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
          headerShadowVisible: false,
          headerTintColor: accent,
          headerTitleStyle: { color: c.text },
          headerStyle: { backgroundColor: c.background },
          contentStyle: { backgroundColor: c.background },
        }}>
        {/* A one-way door: once onboarded it's gone, and back can't reach it. */}
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: 'card', gestureEnabled: false }} />
        </Stack.Protected>
        {/* Everything else waits, or the router would land on the first screen it could find. */}
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, presentation: 'card' }} />
          <Stack.Screen name="exercise/[id]" options={{ presentation: 'card', headerBackButtonDisplayMode: 'minimal' }} />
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
            options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetCornerRadius: radius.sheet }}
          />
          <Stack.Screen name="exercise-new" />
          <Stack.Screen name="exercise-picker" />
          <Stack.Screen name="import" />
          <Stack.Screen name="schedule" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="template/[id]" />
          <Stack.Screen name="workout" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
