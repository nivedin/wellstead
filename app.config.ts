import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json, plus the iPhone's Live Activity when `LIVE_ACTIVITY=1`. Its widget extension reads the
 * layout through an App Group, which a free Apple team can't provision: signing for a device then
 * fails for the app too. Without it the native module is still in, and a rest just shows no Live
 * Activity. Android never links `expo-widgets` (package.json's autolinking exclude).
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [
    ...(config.plugins ?? []),
    ...(process.env.LIVE_ACTIVITY === '1'
      ? [
          [
            'expo-widgets',
            {
              bundleIdentifier: 'com.nivedin.dailygoals.ExpoWidgetsTarget',
              groupIdentifier: 'group.com.nivedin.dailygoals',
            },
          ] as [string, object],
        ]
      : []),
  ],
});
