const { withGradleProperties } = require('expo/config-plugins');

// The camera takes pictures only: without Google's document scanner, which expo-camera otherwise brings, and its
// barcode scanner, left out by the camera's own `barcodeScannerEnabled`. Both need it in `buildFromSource`.
module.exports = (config) =>
  withGradleProperties(config, (config) => {
    config.modResults.push({ type: 'property', key: 'expo.camera.document-scanner-enabled', value: 'false' });
    return config;
  });
