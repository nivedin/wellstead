/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'widget',
  name: 'WellsteadWidgets',
  displayName: 'Wellstead',
  // The first widgets' own, so that those on a Home Screen stay where they are.
  bundleIdentifier: '.ExpoWidgetsTarget',
  deploymentTarget: '17.0',
  entitlements: {
    'com.apple.security.application-groups': ['group.com.nivedin.dailygoals'],
  },
});
