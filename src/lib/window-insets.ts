import { createContext, use, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

/** The window's insets, for what's inside the tabs. */
export const WindowInsets = createContext<EdgeInsets | null>(null);

/**
 * The window's own insets. Inside a tab `useSafeAreaInsets` starts with these too, but takes in iOS's tab bar as well
 * a moment later: what's laid out by it would jump, and a sheet, which covers the bar, would keep clear of it.
 */
export function useWindowInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  return use(WindowInsets) ?? insets;
}

/** How tall a tab bar is over the bottom inset. */
export const TAB_BAR = process.env.EXPO_OS === 'ios' ? 49 : 52;

/**
 * How much of a tab's page is in view over the tab bar, for a page that says how tall it is with `onLayout`: on
 * Android it ends where the bar starts, on iOS it runs on under it.
 */
export function useTabRoom() {
  const { bottom } = useWindowInsets();
  const { height } = useWindowDimensions();
  const [page, setPage] = useState<number | null>(null);
  const bar = page !== null && process.env.EXPO_OS === 'android' ? 0 : TAB_BAR + bottom;
  return { room: (page ?? height) - bar, onLayout: (e: LayoutChangeEvent) => setPage(e.nativeEvent.layout.height) };
}
