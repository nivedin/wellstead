package expo.modules.homewidgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.format.TextStyle
import java.util.Calendar
import java.util.Locale
import java.util.UUID

/** Steps as last read: each day's from the Monday at `start`, and `at` when they were read. */
internal class Steps(val start: Long, val days: JSONArray, val at: Long)

/** The last data the app wrote, which the widgets draw from whether or not the app is running. */
internal object WidgetStore {
  private const val FILE = "home-widgets"
  private const val KEY = "data"
  private const val STEPS = "steps"
  private const val START_KEY = "start-key"

  private fun preferences(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  /** Steps are kept apart, because `StepsWorker` updates them with the app closed. */
  fun save(context: Context, data: String) {
    val preferences = preferences(context).edit().putString(KEY, data)
    val week = JSONObject(data).optJSONObject("week")
    if (week != null && week.has("steps")) {
      val days = week.optJSONArray("steps")
      if (days == null) preferences.remove(STEPS)
      else preferences.putString(STEPS, stepsFor(week.optLong("start"), days, System.currentTimeMillis()))
    }
    preferences.apply()
  }

  /** Null until the app has written, and for anything that won't read. */
  fun load(context: Context): JSONObject? =
    runCatching { preferences(context).getString(KEY, null)?.let(::JSONObject) }.getOrNull()

  fun saveSteps(context: Context, start: Long, days: JSONArray, at: Long) {
    preferences(context).edit().putString(STEPS, stepsFor(start, days, at)).apply()
  }

  /** Null with steps off. Steps saved before readings were timed count as read long ago. */
  fun steps(context: Context): Steps? = runCatching {
    preferences(context).getString(STEPS, null)?.let(::JSONObject)?.let {
      Steps(it.getLong("start"), it.getJSONArray("days"), it.optLong("at"))
    }
  }.getOrNull()

  /** Whether the app has steps on: it clears them when they're turned off. */
  fun stepsOn(context: Context): Boolean = preferences(context).contains(STEPS)

  /**
   * What only this app and its own widget know. Up Next's link carries it, so a link made
   * anywhere else can't start a workout.
   */
  @Synchronized
  fun startKey(context: Context): String {
    val preferences = preferences(context)
    return preferences.getString(START_KEY, null)
      ?: UUID.randomUUID().toString().also { preferences.edit().putString(START_KEY, it).apply() }
  }

  private fun stepsFor(start: Long, days: JSONArray, at: Long) =
    JSONObject().put("start", start).put("days", days).put("at", at).toString()
}

internal fun JSONObject.textOrNull(key: String): String? = if (isNull(key)) null else optString(key)

/** Null for a colour that's missing or won't read. */
internal fun JSONObject.color(key: String): Int? = runCatching { Color.parseColor(getString(key)) }.getOrNull()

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

/**
 * The week streak written for the week from `start`, as it stands in the week from `monday`. It
 * holds through that week, which is still under way as `weekStreak` counts it, and through the next
 * if that one had a workout. Once a week passes with nothing in it, the streak has ended.
 */
internal fun streakOn(monday: Calendar, start: Long, count: Int, streak: Int): Int {
  if (start == monday.timeInMillis) return streak
  val next = Calendar.getInstance(monday.timeZone).apply {
    timeInMillis = start
    add(Calendar.DAY_OF_YEAR, 7)
  }
  return if (next.timeInMillis == monday.timeInMillis && count > 0) streak else 0
}

/** The week's days as the locale shortens them to a letter, Monday first: "M", "T", "W" in English. */
internal fun dayLetters(locale: Locale = Locale.getDefault()): List<String> =
  DayOfWeek.entries.map { it.getDisplayName(TextStyle.NARROW, locale) }

/** Opens a link inside the app, the same way a deep link would. One that starts a workout takes the key. */
internal fun openLink(context: Context, url: String, requestCode: Int): PendingIntent {
  val link = Uri.parse(url)
  val keyed =
    if (link.host == "start") link.buildUpon().appendQueryParameter("key", WidgetStore.startKey(context)).build()
    else link
  return PendingIntent.getActivity(
    context,
    requestCode,
    Intent(Intent.ACTION_VIEW, keyed).setPackage(context.packageName),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
}
