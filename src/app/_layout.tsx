import '@/lib/polyfills';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { hex, radius } from '@/constants/theme';
import { migrate } from '@/db/migrations';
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
          await SplashScreen.hideAsync();
          scheduleWaterReminders(db);
        }}>
        {/* SQLiteProvider never re-renders its children, so the stack reads the scheme itself. */}
        <RootStack />
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = hex[scheme];

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: c.accent,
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
          headerTintColor: c.accent,
          headerTitleStyle: { color: c.text },
          headerStyle: { backgroundColor: c.background },
          contentStyle: { backgroundColor: c.background },
        }}>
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
      </Stack>
    </ThemeProvider>
  );
}
