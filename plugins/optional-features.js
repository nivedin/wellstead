const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Hardware Android infers as required from other settings: a portrait screen from the portrait
 * lock, Wi-Fi from a library's ACCESS_WIFI_STATE, a camera from From a Photo's CAMERA, which takes a
 * picture from the library too, a microphone from Voice Logging's RECORD_AUDIO. The app needs none to
 * work, and Play keeps devices without them from installing it, so all are declared optional.
 */
const FEATURES = [
  'android.hardware.screen.portrait',
  'android.hardware.wifi',
  'android.hardware.camera',
  'android.hardware.camera.autofocus',
  'android.hardware.microphone',
];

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
