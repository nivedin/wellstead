import { createContext, use, useState } from 'react';
import { Platform, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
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
const BAR = process.env.EXPO_OS === 'ios' ? 49 : 52;
/** From iOS 26 it floats, and on a phone without a bottom inset it's as far up as on one with. */
const FLOATS = process.env.EXPO_OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26 ? 83 : 0;

/** How much of the window's foot the tab bar takes, over this bottom inset. */
export const tabBar = (bottom: number) => Math.max(FLOATS, BAR + bottom);

/**
 * How tall a tab's page is, and how much of it is in view over the tab bar, for a page that says so with `onLayout`:
 * on Android it ends where the bar starts, on iOS it runs on under it.
 */
export function useTabRoom() {
  const { bottom } = useWindowInsets();
  const { height } = useWindowDimensions();
  const [laid, setLaid] = useState<number | null>(null);
  const bar = laid !== null && process.env.EXPO_OS === 'android' ? 0 : tabBar(bottom);
  const page = laid ?? height;
  return { page, room: page - bar, onLayout: (e: LayoutChangeEvent) => setLaid(e.nativeEvent.layout.height) };
}
