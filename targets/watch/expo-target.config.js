/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'watch',
  name: 'WellsteadWatch',
  displayName: 'Wellstead',
  bundleIdentifier: '.watch',
  deploymentTarget: '10.0',
  // An opaque PNG: the plugin can't take expo.icon here (apple-targets #207).
  icon: '../../assets/images/watch-icon.png',
  entitlements: {
    'com.apple.developer.healthkit': true,
  },
});
