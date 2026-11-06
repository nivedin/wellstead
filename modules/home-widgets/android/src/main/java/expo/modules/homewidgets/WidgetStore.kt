package expo.modules.homewidgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import org.json.JSONObject
import java.util.Calendar

/** The last data the app wrote, which the widgets draw from whether or not the app is running. */
internal object WidgetStore {
  private const val FILE = "home-widgets"
  private const val KEY = "data"

  fun save(context: Context, data: String) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, data).apply()
  }

  fun load(context: Context): JSONObject? =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null)?.let(::JSONObject)
}

internal fun JSONObject.textOrNull(key: String): String? = if (isNull(key)) null else getString(key)

internal fun JSONObject.color(key: String): Int = Color.parseColor(getString(key))

internal fun startOfToday(): Calendar = Calendar.getInstance().apply {
  set(Calendar.HOUR_OF_DAY, 0)
  set(Calendar.MINUTE, 0)
  set(Calendar.SECOND, 0)
  set(Calendar.MILLISECOND, 0)
}

/** Today's place in a week that starts on Monday. */
internal fun dayOfWeek(today: Calendar): Int = (today.get(Calendar.DAY_OF_WEEK) + 5) % 7

/** Opens a link inside the app, the same way a deep link would. */
internal fun openLink(context: Context, url: String, requestCode: Int): PendingIntent =
  PendingIntent.getActivity(
    context,
    requestCode,
    Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
