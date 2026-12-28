package expo.modules.homewidgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.graphics.Paint
import android.util.SizeF
import android.widget.RemoteViews
import java.text.NumberFormat
import java.time.DayOfWeek
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

/** Monday first, as the week goes. */
private fun names(style: TextStyle) = DayOfWeek.entries.map { it.getDisplayName(style, Locale.getDefault()) }

/** The week's workouts, a plate a day, and steps. */
class WeekWidget : HomeWidget() {
  override fun views(moment: Moment, size: SizeF): RemoteViews {
    val large = size.width >= 240 && size.height >= 290
    return Stage.views(moment, size, "dailygoals://profile", if (large) R.layout.home_widget_week_large else R.layout.home_widget_week_small) {
      val week = moment.day?.week ?: return@views
      count(week)
      if (large) days(week) else plates(week)
    }
  }

  override fun onEnabled(context: Context) {
    if (WidgetStore.steps(context) != null) StepsWorker.schedule(context)
  }

  override fun onDisabled(context: Context) = StepsWorker.cancel(context)

  /** The number of workouts, and against the plan. */
  private fun Stage.count(week: HomeDay.Week) {
    text(R.id.home_widget_count, week.count.toString())
    text(R.id.home_widget_of, if (week.of > 0) "of ${week.of}" else if (week.count == 1) "workout" else "workouts")
  }

  /** A plate a day, with its steps above it. They're one picture, as a widget can't be told how high a bar is. */
  private fun Stage.plates(week: HomeDay.Week) {
    val home = moment.home ?: return
    val walked = home.steps(moment.now)
    val wide = size.width - 29
    val round = min(wide / 7.17f, 5 + wide / 10).coerceAtMost(44f)
    // Under the bars, the plates and their letters.
    val foot = round + 21
    show(R.id.home_widget_steps, walked != null)
    text(R.id.home_widget_walked, walked?.today?.let(NumberFormat.getIntegerInstance()::format) ?: "–")

    // A widget higher than an iPhone's has room for what's next, where there are no steps.
    val next = week.days.getOrNull(week.next)?.takeIf { walked == null && size.height >= 200 }
    val full = names(TextStyle.FULL)
    show(R.id.home_widget_then, next != null)
    text(R.id.home_widget_then_label, if (week.next == week.today) "Today" else if (week.next == week.today + 1) "Tomorrow" else full.getOrNull(week.next))
    text(R.id.home_widget_then_name, next?.name)
    // And on one as wide as the larger ones, for its body.
    val body = next != null && size.width >= 240
    inset(R.id.home_widget_then, right = if (body) 106f else 0f, bottom = max(0f, round - 18))
    show(R.id.home_widget_body, body)
    if (body) {
      val right = (size.width - 338).let { if (it < 0) it * 0.7f else it }
      val above = size.height - 13 - foot
      paint(R.id.home_widget_body, left = right + 144, foot = above) {
        behind(right + 262, 62f, 118f)
        show(week.picture, Laid(150f, right + 188, -14f, 0.55f * above to above))
      }
    }

    val most = max(walked?.days?.maxOrNull() ?: 0, max(home.steps?.goal ?: 0, 1))
    val letters = names(TextStyle.NARROW)
    // How high the bars go.
    val bars = 30 + (0.6f * (size.height - 176)).coerceIn(0f, 60f)
    views.setImageViewBitmap(R.id.home_widget_picture, still(wide, bars + foot) {
      for ((i, day) in week.days.withIndex()) {
        val today = i == week.today
        val x = round / 2 + i * (wide - round) / 6
        val steps = walked?.days?.getOrNull(i)?.takeIf { i <= week.today } ?: 0
        if (steps > 0) {
          val high = max(5f, bars * steps / most)
          drawRoundRect(x - 2.5f, bars - high, x + 2.5f, bars, 2.5f, 2.5f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (today) look.accent else look.bar })
        }
        val left = x - round / 2
        val faint = saveLayerAlpha(left, bars + 4, left + round, bars + 4 + round, if (day.faint) 140 else 255)
        show(Drawn(home.data.plate(day.plate, today)), Laid(round, left, bars + 4))
        restoreToCount(faint)
        drawText(letters[i], x, bars + round + 18, type(if (round > 24) 13f else 11f, 600).apply { textAlign = Paint.Align.CENTER; color = if (today) look.text else look.second })
      }
    })
    views.setContentDescription(R.id.home_widget_picture, week.days.withIndex().filter { it.value.name.isNotEmpty() }.joinToString(". ") { (i, day) -> "${full[i]}, ${day.name}" })
  }

  /** What each day's for, and the next one's body. */
  private fun Stage.days(week: HomeDay.Week) {
    val home = moment.home ?: return
    val wide = size.width
    paint(R.id.home_widget_picture, left = wide - 232) {
      behind(wide - 82, 130f, 150f)
      show(week.picture, Laid(208f, wide - 180, -10f, 0.66f * (size.height + 10) - 10 to 0.98f * (size.height + 10) - 10))
    }
    val short = names(TextStyle.SHORT)
    views.removeAllViews(R.id.home_widget_days)
    for ((i, day) in week.days.withIndex()) {
      val next = i == week.next
      val row = Stage(moment, look, size, R.layout.home_widget_day)
      row.plate(R.id.home_widget_plate, home.data.plate(day.plate, today = i == week.today), 24f, strength = if (day.faint) 0.6f else 1f)
      row.text(R.id.home_widget_label, short[i])
      if (next) row.views.setTextColor(R.id.home_widget_label, look.accent)
      val rest = day.plate == HomeDay.Plate.rest
      row.text(R.id.home_widget_next, day.name.takeIf { next })
      row.text(R.id.home_widget_rest, day.name.takeIf { rest && !next })
      row.text(R.id.home_widget_name, day.name.takeIf { !rest && !next })
      if (day.plate == HomeDay.Plate.done) row.views.setTextColor(R.id.home_widget_name, look.second)
      views.addView(R.id.home_widget_days, row.views)
    }
  }

  companion object {
    fun isPlaced(context: Context): Boolean =
      AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, WeekWidget::class.java))?.isNotEmpty() == true
  }
}
