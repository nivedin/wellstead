package expo.modules.homewidgets

import org.json.JSONArray
import org.json.JSONObject

/**
 * What the widgets show, as the app tells it: `WidgetData` in `src/lib/widget-data.ts`. What they make of it is the
 * iPhone's too, `Home.swift` in `targets/widgets/Core`: a change to one is made to the other.
 */
internal class HomeData(json: JSONObject) {
  /** One for each day from the one it was written on. */
  val days: List<HomeDay> = json.getJSONArray("days").objects().map(::HomeDay)

  /** Of the first of those days, as is `water`, which is in the unit it's shown in. */
  val protein = json.getJSONObject("protein").let { Amount(it.getInt("goal"), it.getInt("grams"), it.getInt("usual"), "g") }
  val water = json.getJSONObject("water").let { Amount(it.getInt("goal"), it.getInt("amount"), it.getInt("glass"), it.getString("unit")) }
  val dark = Shades(json.getJSONObject("looks").getJSONObject("dark"))
  val light = Shades(json.getJSONObject("looks").getJSONObject("light"))

  /** Someone standing, plain and lit. */
  val plain: String = json.getJSONObject("figure").getString("plain")
  val lit: String = json.getJSONObject("figure").getString("lit")
  private val plates: JSONObject = json.getJSONObject("plates")

  fun plate(plate: HomeDay.Plate, today: Boolean = false): String = (if (today) plates.getJSONObject("today") else plates).getString(plate.name)

  /** `more`: what one tap logs. */
  data class Amount(val goal: Int, val amount: Int, val more: Int, val unit: String)

  /** The accent's own, as "#RRGGBB". */
  class Shades(json: JSONObject) {
    val accent: String = json.getString("accent")
    val hot: String = json.getString("hot")
    val pool: String = json.getString("pool")
  }
}

internal class HomeDay(json: JSONObject) {
  enum class Plate { done, open, rest }
  data class Words(val label: String, val name: String)
  data class Lift(val name: String, val load: String)

  class Today(json: JSONObject) {
    /** When it's for, "Today", and with how long it took last time: "Today · 46 min". */
    val whenFor: String = json.getString("when")
    val label: String = json.getString("label")
    val name: String = json.getString("name")
    val line: String? = json.textOrNull("line")

    /** What's been done today, and how long it took. */
    val done: Words? = json.optJSONObject("done")?.let { Words(it.getString("took"), it.getString("name")) }

    /** What Start opens: only on the day's own workout. */
    val start: String? = json.textOrNull("start")
    val then: Words? = json.optJSONObject("then")?.let { Words(it.getString("label"), it.getString("name")) }

    /** Each lift and what it asks: on a rest day, the next workout's. */
    val lifts: List<Lift> = json.getJSONArray("lifts").objects().map { Lift(it.getString("name"), it.getString("load")) }
    val picture = Drawn(json.getJSONObject("picture"))
  }

  class Week(json: JSONObject) {
    data class Day(val plate: Plate, val faint: Boolean, val name: String)
    val start: Long = json.getLong("start")

    /** Days trained, and planned: 0 without a plan. */
    val count: Int = json.getInt("count")
    val of: Int = json.getInt("of")

    /** Monday first. */
    val days: List<Day> = json.getJSONArray("days").objects().map { Day(Plate.valueOf(it.getString("plate")), it.getBoolean("faint"), it.getString("name")) }
    val today: Int = json.getInt("today")

    /** The next to train on this week, or -1. */
    val next: Int = json.getInt("next")
    val picture = Drawn(json.getJSONObject("picture"))
  }

  class Streak(json: JSONObject) {
    val number: Int = json.getInt("number")
    val unit: String = json.getString("unit")
    val line: String = json.getString("line")
    val picture = Drawn(json.getJSONObject("picture"))
  }

  val day: Long = json.getLong("day")
  val today = Today(json.getJSONObject("today"))
  val week = Week(json.getJSONObject("week"))
  val streak = Streak(json.getJSONObject("streak"))
}

/** Some protein or water logged on a widget, for the app to write down when it next runs: `WidgetTap` there. */
internal data class HomeTap(val id: String, val kind: Kind, val amount: Int, val at: Long) {
  enum class Kind { protein, water }

  fun toJson(): JSONObject = JSONObject().put("id", id).put("kind", kind.name).put("amount", amount).put("at", at)

  companion object {
    fun from(json: JSONObject) = HomeTap(json.getString("id"), Kind.valueOf(json.getString("kind")), json.getInt("amount"), json.getLong("at"))
  }
}

/** Each day's steps of the week that began at `start`, as read on the day `on`. */
internal data class Steps(val start: Long, val days: List<Int>, val on: Long, val goal: Int) {
  fun toJson(): JSONObject = JSONObject().put("start", start).put("days", JSONArray(days)).put("on", on).put("goal", goal)

  companion object {
    fun from(json: JSONObject) =
      Steps(json.getLong("start"), json.getJSONArray("days").let { days -> List(days.length()) { days.getInt(it) } }, json.getLong("on"), json.getInt("goal"))
  }
}

/** It comes as it was set, not at all, or without the amount it tells of, which is an old one. */
internal enum class Reminder { asSet, off, outdated }

/** The steps to show for a day's week, and how many there've been on it: null until they've been read on it. */
internal data class Walked(val days: List<Int>, val today: Int?)

/** What a widget draws: what the app last said, the steps last read, and what's been logged on a widget since. */
internal class Home(val data: HomeData, val steps: Steps? = null, private val taps: List<HomeTap> = emptyList()) {
  /** The day it is, or nothing once the app has been shut past the last it told of. */
  fun day(now: Long): HomeDay? = data.days.lastOrNull { it.day <= now }?.takeIf { now - it.day < 25 * 3_600_000L }

  /** What there's been of either that day: a new one starts at nothing, and what's been logged since counts. */
  fun amount(kind: HomeTap.Kind, now: Long): Int {
    val day = day(now) ?: return 0
    val written = if (day.day != data.days[0].day) 0 else if (kind == HomeTap.Kind.protein) data.protein.amount else data.water.amount
    return written + taps.filter { it.kind == kind && it.at >= day.day && it.at <= now }.sumOf { it.amount }
  }

  /** What becomes of a reminder the app set for `at`, by what's been logged on a widget since. */
  fun reminder(kind: HomeTap.Kind, at: Long): Reminder {
    val day = day(at) ?: return Reminder.asSet
    val last = taps.lastOrNull { it.kind == kind && it.at >= day.day && it.at <= at } ?: return Reminder.asSet
    val goal = if (kind == HomeTap.Kind.protein) data.protein.goal else data.water.goal
    val early = kind == HomeTap.Kind.water && at - last.at < 2 * 3_600_000L
    return if (early || amount(kind, at) >= goal) Reminder.off else Reminder.outdated
  }

  fun steps(now: Long): Walked? {
    val (steps, day) = (steps ?: return null) to (day(now) ?: return null)
    val days = if (steps.start == day.week.start) steps.days else emptyList()
    return Walked(days, if (steps.on == day.day) days.getOrNull(day.week.today) else null)
  }

  companion object {
    /** The steps once the app has spoken. Those it leaves out aren't read yet, so the last there were stand. */
    fun stepsAfter(json: JSONObject, last: Steps?): Steps? = if (json.has("steps")) json.optJSONObject("steps")?.let(Steps::from) else last
  }
}

/** How much of a goal there's been, 0 to 1. */
internal fun share(amount: Int, goal: Int): Float = if (goal > 0) minOf(1f, amount.toFloat() / goal) else 0f

internal fun JSONObject.textOrNull(key: String): String? = if (isNull(key)) null else getString(key)
