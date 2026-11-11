import * as SplashScreen from 'expo-splash-screen';

/** How the splash screen looks, for what picks up where it leaves off: as `expo-splash-screen` has it in `app.json`. */
export const splash = { color: '#8C1D40', mark: 96 };

let up = true;

/** Whether the splash screen is still over the app: only until the first screen lifts it. */
export const splashUp = () => up;

/** Lifts the splash screen off the first screen. */
export function liftSplash() {
  if (!up) return;
  up = false;
  SplashScreen.hideAsync();
}
