const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Hardware Android infers as required from other settings: a portrait screen from the portrait
 * lock, Wi-Fi from a library's ACCESS_WIFI_STATE. The app needs neither to work, and Play keeps
 * devices without them from installing it, so both are declared optional.
 */
const FEATURES = ['android.hardware.screen.portrait', 'android.hardware.wifi'];

module.exports = function withOptionalFeatures(config) {
  return withAndroidManifest(config, (manifest) => {
    const root = manifest.modResults.manifest;
    const declared = (root['uses-feature'] ??= []);
    for (const name of FEATURES) {
      const own = declared.find((feature) => feature.$['android:name'] === name);
      if (own) own.$['android:required'] = 'false';
      else declared.push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    return manifest;
  });
};
