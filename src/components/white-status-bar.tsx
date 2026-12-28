import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

/** The status bar for a page that's black in light mode too: white, and only while it's in front. */
export function WhiteStatusBar() {
  return useIsFocused() && <StatusBar style="light" />;
}
