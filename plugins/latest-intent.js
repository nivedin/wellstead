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
    // A new template of MainActivity can leave nothing for the replaces above to find.
    for (const needed of ['import android.content.Intent', 'setIntent(intent)']) {
      if (!activity.modResults.contents.includes(needed)) {
        throw new Error(`plugins/latest-intent.js could not add "${needed}" to MainActivity: its template has changed.`);
      }
    }
    return activity;
  });
};
