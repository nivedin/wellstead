const { withMainActivity } = require('expo/config-plugins');

/**
 * Keeps the activity's intent current. Android restarts a killed app with the link that first
 * opened it, and delivers a newer one before JS is listening, so a widget tap would be lost.
 */
module.exports = function withLatestIntent(config) {
  return withMainActivity(config, (activity) => {
    if (activity.modResults.contents.includes('setIntent(intent)')) return activity;
    activity.modResults.contents = activity.modResults.contents
      .replace('import android.os.Bundle', 'import android.content.Intent\nimport android.os.Bundle')
      .replace(
        /^class MainActivity.*\{$/m,
        (line) => `${line}
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }
`,
      );
    return activity;
  });
};
