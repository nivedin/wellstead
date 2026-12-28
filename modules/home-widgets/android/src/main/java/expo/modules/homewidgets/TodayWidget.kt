package expo.modules.homewidgets

import android.graphics.Paint
import android.graphics.Typeface
import android.util.SizeF
import android.widget.RemoteViews
import kotlin.math.min

/** What there is to say of the day, whichever the widget's size. */
internal class TodayWords(moment: Moment) {
  var label = ""

  /** The workout under way began then, and `label` counts from it. */
  var since: Long? = null
  var name = "Wellstead"
  var line: String? = null
  var done: HomeDay.Words? = null
  var button = "Open"
  var url = "dailygoals://"
  var then: HomeDay.Words? = null
  var lifts = emptyList<HomeDay.Lift>()
  var picture: Drawn? = null

  /** Someone resting. */
  var seated = false
  var share: Float? = null

  /** As the small one has room for, and shorter still. */
  var short = "Wellstead"
  var brief: String? = null
  var small = ""
  var starts = false

  init {
    val card = moment.card
    val today = moment.day?.today
    if (card != null) {
      val (plan, state) = card
      val set = plan.sets[state.at]
      val sets = plan.done + state.at
      label = plan.name
      since = plan.startedAt
      name = set.lift
      line = listOf(set.place, set.load).filter { it.isNotEmpty() }.joinToString(" · ")
      button = "Resume"
      url = "dailygoals://workout"
      then = HomeDay.Words("Sets", "$sets of ${plan.of}")
      // The lifts still to come, each by its next set.
      lifts = plan.sets.drop(state.at + 1).filter { it.fresh && it.does != CardSet.Does.open }.map { HomeDay.Lift(it.lift, it.load) }
      picture = set.picture
      share = share(sets, plan.of)
      small = if (set.place.isEmpty()) set.lift else "${set.lift} · ${set.place.replace("Set ", "")}"
      brief = set.lift
      short = set.load.ifEmpty { set.lift }
      starts = true
    } else if (today != null) {
      label = today.label
      small = today.whenFor
      name = today.name
      short = today.name
      line = today.line
      done = today.done
      then = today.then
      lifts = today.lifts
      picture = today.picture
      seated = today.name == "Rest Day"
      starts = today.start != null
      button = if (starts) "Start" else ""
      url = today.start ?: "dailygoals://"
    }
  }

  /** Where the larger ones lead but for their button: one that starts a workout is on that alone. */
  val page = if (starts && since == null) "dailygoals://" else url
}

/** What's to be done today, and once it is, tomorrow. It was called Up Next. */
class UpNextWidget : HomeWidget() {
  override fun views(moment: Moment, size: SizeF): RemoteViews {
    val words = TodayWords(moment)
    return when {
      size.width < 240 -> Stage.views(moment, size, words.url, R.layout.home_widget_today_small) { small(words) }
      size.height < 290 -> Stage.views(moment, size, words.page, R.layout.home_widget_today_medium) { medium(words) }
      else -> Stage.views(moment, size, words.page, R.layout.home_widget_today_large) { large(words) }
    }
  }

  private fun Stage.medium(words: TodayWords) {
    // On one narrower than an iPhone's, someone stands nearer its edge, and the lifts are their names alone.
    val right = (size.width - 338).let { if (it < 0) it * 0.7f else it }
    val foot = size.height
    // Most phones' two rows are higher than an iPhone's: there the one resting is larger, and the first lifts stand in place of their names.
    val k = (foot / 176).coerceIn(1f, 1.3f)
    paint(R.id.home_widget_picture, left = right + 144) {
      behind(right + 262, 62f, 118f, if (words.seated) 0.7f else 1f)
      // The one resting is shown whole, down to where the words are.
      words.picture?.let {
        if (words.seated) show(it, Laid(134 * k, right + 196 - 118 * (k - 1), 10f, 116 * k to 160 * k))
        else show(it, Laid(150f, right + 188, -14f, 0.58f * (foot + 14) - 14 to 0.96f * (foot + 14) - 14))
      }
    }
    say(words)
    val room = ((foot - if (words.done == null) 133 else 134) / 20).toInt()
    val listed = room >= 3 && words.lifts.isNotEmpty() && !words.seated && words.since == null
    show(R.id.home_widget_lifts, listed)
    if (listed) {
      val loads = right >= 0
      val beside = if (loads) 40f else 0f
      inset(R.id.home_widget_lifts, beside)
      list(words.lifts, room, R.layout.home_widget_lift_short, 13f, size.width - 122 - beside, loads)
      text(R.id.home_widget_line, null)
    }
    // What's done stands at the top, and what's next at the foot.
    show(R.id.home_widget_gap, words.done != null)
    show(R.id.home_widget_foot, words.done == null && (words.button.isNotEmpty() || words.then != null))
    show(R.id.home_widget_space, words.done == null)
  }

  /** The same, with every lift. */
  private fun Stage.large(words: TodayWords) {
    val wide = size.width
    val foot = words.done == null && words.button.isNotEmpty()
    // The lifts stand under someone, who's smaller where there are many of them, and larger on one higher than an iPhone's.
    val under = size.height - if (foot) 64 else 16
    val deep = if (words.seated) 200 else 170
    val most = ((under - 0.78f * deep) / 26).toInt()
    val k = ((under - 26 * min(words.lifts.size, most)) / deep).coerceIn(0.78f, (size.height / 382).coerceIn(1f, 1.25f))
    paint(R.id.home_widget_picture, left = wide - 260, foot = 250 * k) {
      behind(wide - 86, 100 * k, 150 * k)
      words.picture?.let {
        if (words.seated) show(it, Laid(188 * k, wide - 75 - 103 * k, 14f, 162 * k to 225 * k))
        else show(it, Laid(214 * k, wide - 85 - 118 * k, -34 * k, 128 * k to 198 * k))
      }
    }
    say(words)
    if (words.since == null && !words.seated) text(R.id.home_widget_line, null)
    val next = words.then?.takeIf { words.seated && words.done == null }
    show(R.id.home_widget_next, next != null)
    text(R.id.home_widget_next_label, next?.label)
    text(R.id.home_widget_next_name, next?.name)
    list(words.lifts, most, R.layout.home_widget_lift, 15f, wide - 36)
    show(R.id.home_widget_foot, foot)
  }

  /** The lifts and what each asks, and how many more there are than there's room for. All are as large as the longest can be. */
  private fun Stage.list(lifts: List<HomeDay.Lift>, room: Int, layout: Int, largest: Float, wide: Float, loads: Boolean = true) {
    val shown = if (lifts.size > room) lifts.take(room - 1) else lifts
    val ink = Paint(Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply {
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      textSize = largest
    }
    val fits = shown.minOfOrNull { largest * (wide - if (loads) ink.measureText(it.load) + 12 else 0f) / ink.measureText(it.name) } ?: largest
    val dp = fits.coerceIn(11f, largest)
    views.removeAllViews(R.id.home_widget_lifts)
    for (lift in shown) {
      val row = Stage(moment, look, size, layout)
      row.text(R.id.home_widget_lift, lift.name)
      row.sized(R.id.home_widget_lift, dp)
      row.text(R.id.home_widget_load, lift.load.takeIf { loads })
      views.addView(R.id.home_widget_lifts, row.views)
    }
    if (shown.size == lifts.size) return
    val more = Stage(moment, look, size, layout)
    more.text(R.id.home_widget_lift, "+${lifts.size - shown.size}")
    more.sized(R.id.home_widget_lift, dp)
    more.views.setTextColor(R.id.home_widget_lift, look.second)
    views.addView(R.id.home_widget_lifts, more.views)
  }

  /** What the medium and the large have in common. */
  private fun Stage.say(words: TodayWords) {
    show(R.id.home_widget_day, words.done != null)
    show(R.id.home_widget_done, words.done != null)
    tick(R.id.home_widget_tick)
    text(R.id.home_widget_done_name, words.done?.name)
    text(R.id.home_widget_done_took, words.done?.label)
    val since = words.since
    text(R.id.home_widget_label, words.label.takeIf { since == null && it.isNotEmpty() })
    if (since != null) since(R.id.home_widget_since, words.label, since)
    text(R.id.home_widget_name, words.name)
    text(R.id.home_widget_line, words.line.takeIf { since == null })
    text(R.id.home_widget_set, words.line.takeIf { since != null })
    text(R.id.home_widget_action, words.button)
    show(R.id.home_widget_button, words.button.isNotEmpty())
    show(R.id.home_widget_play, words.button == "Start")
    link(R.id.home_widget_button, words.url)
    show(R.id.home_widget_then, words.then != null)
    text(R.id.home_widget_then_label, words.then?.label)
    text(R.id.home_widget_then_name, words.then?.name)
    heat(R.id.home_widget_heat, words.share)
  }

  private fun Stage.small(words: TodayWords) {
    // As drawn at 158 square, and on a taller one larger, about the same middle.
    val k = size.height.coerceIn(size.width, 1.3f * size.width) / 158
    val middle = 0.64f * size.width
    val down = size.height / 158
    paint(R.id.home_widget_picture) {
      behind(0.62f * size.width, 0.36f * size.height, 92 * k, if (words.seated) 0.8f else 1f)
      words.picture?.let {
        if (words.seated) show(it, Laid(118 * k, middle - 61 * k, 8 * down, 67 * down to 116 * down))
        else show(it, Laid(152 * k, middle - 76 * k, -33 * k, 58 * down to 106 * down))
      }
    }
    show(R.id.home_widget_button, words.starts)
    views.setContentDescription(R.id.home_widget_button, words.button)
    val plate = moment.home?.data?.plate(if (words.done == null) HomeDay.Plate.rest else HomeDay.Plate.done)?.takeIf { !words.starts && (words.done != null || words.seated) }
    show(R.id.home_widget_plate, plate != null)
    if (plate != null) plate(R.id.home_widget_plate, plate, 28f, words.done?.let { "${it.name} done" })
    val fits = type(13f, 600).measureText(words.small) <= size.width - 30
    text(R.id.home_widget_label, (if (fits) words.small else words.brief ?: words.small).ifEmpty { null })
    text(R.id.home_widget_name, words.short)
    heat(R.id.home_widget_heat, words.share)
  }
}

/** A day's plate by itself, so many dp across. */
internal fun Stage.plate(id: Int, name: String, size: Float, says: String? = null, strength: Float = 1f) {
  views.setImageViewBitmap(id, still(size, size) { show(Drawn(name), Laid(size)) })
  views.setInt(id, "setImageAlpha", (255 * strength).toInt())
  if (says != null) views.setContentDescription(id, says)
}

/** How large the smaller widgets' things are against how they're drawn, at 158 square. */
internal val Stage.k get() = min(size.width, size.height) / 158
