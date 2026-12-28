package expo.modules.homewidgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** What the app last told the widgets, and what's been logged on them since: kept, as they're drawn with the app shut. */
internal object WidgetStore {
  private const val DATA = "data"
  private const val STEPS = "steps"
  private const val TAPS = "taps"
  private const val START_KEY = "start-key"

  private fun preferences(context: Context) = context.getSharedPreferences("home-widgets", Context.MODE_PRIVATE)

  /** Null until the app has run, and for what an earlier version left. */
  @Synchronized
  fun read(context: Context): Home? = runCatching {
    preferences(context).getString(DATA, null)?.let { Home(HomeData(JSONObject(it)), steps(context), taps(context)) }
  }.getOrNull()

  /** What the app says now, with the taps it has written down. Whether that's anything new. */
  @Synchronized
  fun take(context: Context, data: String, written: List<String>): Boolean {
    val preferences = preferences(context)
    val last = steps(context)
    val steps = Home.stepsAfter(JSONObject(data), last)
    if (written.isEmpty() && steps == last && data == preferences.getString(DATA, null)) return false
    preferences.edit()
      .putString(DATA, data)
      .putString(STEPS, steps?.toJson()?.toString())
      .putString(TAPS, told(taps(context).filter { it.id !in written }))
      .commit()
    return true
  }

  /** Kept before anything else is done, as the phone may end the app at any time. */
  @Synchronized
  fun log(context: Context, kind: HomeTap.Kind, amount: Int) {
    val tap = HomeTap(UUID.randomUUID().toString(), kind, amount, System.currentTimeMillis())
    preferences(context).edit().putString(TAPS, told(taps(context) + tap)).commit()
  }

  /** Oldest first. */
  @Synchronized
  fun taps(context: Context): List<HomeTap> =
    preferences(context).getString(TAPS, null)?.let { JSONArray(it).objects().map(HomeTap::from) } ?: emptyList()

  private fun told(taps: List<HomeTap>) = JSONArray(taps.map(HomeTap::toJson)).toString()

  /** Null with steps off, and for what an earlier version left. */
  fun steps(context: Context): Steps? =
    runCatching { preferences(context).getString(STEPS, null)?.let { Steps.from(JSONObject(it)) } }.getOrNull()

  /** Read by `StepsWorker` with the app shut. */
  @Synchronized
  fun walked(context: Context, start: Long, days: List<Int>, on: Long) {
    val steps = steps(context)?.copy(start = start, days = days, on = on) ?: return
    preferences(context).edit().putString(STEPS, steps.toJson().toString()).apply()
  }

  /** What only the app and its widgets know. Start's link carries it, so a link made anywhere else can't start a workout. */
  @Synchronized
  fun startKey(context: Context): String {
    val preferences = preferences(context)
    return preferences.getString(START_KEY, null)
      ?: UUID.randomUUID().toString().also { preferences.edit().putString(START_KEY, it).apply() }
  }
}
