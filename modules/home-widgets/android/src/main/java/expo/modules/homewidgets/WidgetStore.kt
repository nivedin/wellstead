package expo.modules.homewidgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** The last data the app wrote, which the widgets draw from whether or not the app is running. */
internal object WidgetStore {
  private const val FILE = "home-widgets"
  private const val KEY = "data"
  private const val STEPS = "steps"

  private fun preferences(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  /** Steps are kept apart, because `StepsWorker` updates them with the app closed. */
  fun save(context: Context, data: String) {
    val preferences = preferences(context).edit().putString(KEY, data)
    val week = JSONObject(data).getJSONObject("week")
    if (week.has("steps")) {
      if (week.isNull("steps")) preferences.remove(STEPS)
      else preferences.putString(STEPS, stepsFor(week.getLong("start"), week.getJSONArray("steps")))
    }
    preferences.apply()
  }

  fun load(context: Context): JSONObject? = preferences(context).getString(KEY, null)?.let(::JSONObject)

  fun saveSteps(context: Context, start: Long, days: JSONArray) {
    preferences(context).edit().putString(STEPS, stepsFor(start, days)).apply()
  }

  /** This week's steps, Monday first. Null with steps off, or if they're from an earlier week. */
  fun steps(context: Context, start: Long): JSONArray? =
    loadSteps(context)?.takeIf { it.getLong("start") == start }?.getJSONArray("days")

  /** Whether the app has steps on: it clears them when they're turned off. */
  fun stepsOn(context: Context): Boolean = loadSteps(context) != null

  private fun loadSteps(context: Context) = preferences(context).getString(STEPS, null)?.let(::JSONObject)

  private fun stepsFor(start: Long, days: JSONArray) =
    JSONObject().put("start", start).put("days", days).toString()
}

internal fun JSONObject.textOrNull(key: String): String? = if (isNull(key)) null else getString(key)

internal fun JSONObject.color(key: String): Int = Color.parseColor(getString(key))

internal fun startOfToday(): Calendar = Calendar.getInstance().apply {
  set(Calendar.HOUR_OF_DAY, 0)
  set(Calendar.MINUTE, 0)
  set(Calendar.SECOND, 0)
  set(Calendar.MILLISECOND, 0)
}

internal fun startOfWeek(today: Calendar): Calendar =
  (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -dayOfWeek(today)) }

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
