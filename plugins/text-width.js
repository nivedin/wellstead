const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

const STYLE = 'AppText';

/**
 * From Android 15 a text view lays its words out by the edges they're drawn to, while React Native measures them by
 * how far each letter moves the next one on. A line that ends in a letter that leans out, the "f" of "Turn Off", then
 * doesn't fit the box it was measured for, and its last word is gone. This has the view go by what was measured.
 */
module.exports = function withTextWidth(config) {
  return withAndroidStyles(config, (styles) => {
    const { resources } = styles.modResults;
    resources.style = (resources.style ?? []).filter((style) => style.$.name !== STYLE);
    resources.style.push({
      $: { name: STYLE, parent: 'Widget.AppCompat.TextView' },
      item: [{ $: { name: 'android:useBoundsForWidth', 'tools:targetApi': '35' }, _: 'false' }],
    });
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      name: 'android:textViewStyle',
      value: `@style/${STYLE}`,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
    });
    return styles;
  });
};
