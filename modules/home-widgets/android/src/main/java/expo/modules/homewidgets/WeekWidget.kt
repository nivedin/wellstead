package expo.modules.homewidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormatSymbols
import java.text.NumberFormat

private val MUTED = Color.parseColor("#8E8E93")
private val PAST_STEPS = Color.argb(140, 142, 142, 147)

/** The days trained this week against the plan, and steps. Tapping it opens Profile. */
class WeekWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    manager.updateAppWidget(ids, views(context))
  }

  override fun onEnabled(context: Context) {
    if (WidgetStore.stepsOn(context)) StepsWorker.schedule(context)
  }

  override fun onDisabled(context: Context) = StepsWorker.cancel(context)

  companion object {
    fun isPlaced(context: Context): Boolean =
      AppWidgetManager.getInstance(context)
        .getAppWidgetIds(ComponentName(context, WeekWidget::class.java))
        .isNotEmpty()

    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, WeekWidget::class.java))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, views(context))
    }

    /** Whatever goes wrong with what's stored, as after an update that changed it, the widget still opens the app. */
    private fun views(context: Context): RemoteViews =
      try {
        filled(context, WidgetStore.load(context))
      } catch (_: Exception) {
        RemoteViews(context.packageName, R.layout.home_widget_week).apply {
          setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://profile", 2))
        }
      }

    private fun filled(context: Context, data: JSONObject?): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.home_widget_week)
      val week = data?.optJSONObject("week")
      val today = startOfToday()
      val monday = startOfWeek(today)
      // A new week starts empty, even if the app hasn't run since.
      val current = week?.takeIf { it.optLong("start") == monday.timeInMillis }
      val trained = current?.optJSONArray("days")

      val count = current?.optInt("count") ?: 0
      // Every week has the same plan, so a new one reads "0 of 4".
      val planned = week?.optInt("planned") ?: 0
      views.setTextViewText(
        R.id.home_widget_count,
        if (planned > 0) context.getString(R.string.home_widget_week_count, count, planned) else count.toString(),
      )
      val fill = data?.optJSONObject("colors")?.color("fill") ?: MUTED
      val read = WidgetStore.steps(context)
      val steps = read?.takeIf { it.start == monday.timeInMillis }?.days
      val todayIndex = dayOfWeek(today)
      // Read on an earlier day, as with no reading allowed in the background, they say nothing of today.
      val todaySteps = steps?.takeIf { read.at >= today.timeInMillis }?.optLong(todayIndex)
      views.setViewVisibility(R.id.home_widget_steps_row, if (read == null) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.home_widget_steps, todaySteps?.let(NumberFormat.getIntegerInstance()::format) ?: "–")
      views.setImageViewBitmap(
        R.id.home_widget_days,
        chart(context, trained, steps, week?.optLong("stepGoal") ?: 0, todayIndex, fill),
      )
      views.setContentDescription(R.id.home_widget_days, description(context, trained, steps, todayIndex))
      views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://profile", 2))
      return views
    }

    /** The chart in words: the days trained, then each day's steps so far. */
    private fun description(context: Context, trained: JSONArray?, steps: JSONArray?, today: Int): String {
      // Monday first, from a list that starts on Sunday at 1.
      val names = DateFormatSymbols.getInstance().weekdays.let { all -> List(7) { all[(it + 1) % 7 + 1] } }
      val done = (0 until 7).filter { trained?.optBoolean(it) == true }.map(names::get)
      val walked = (0..today).filter { (steps?.optLong(it) ?: 0) > 0 }.map {
        context.getString(R.string.home_widget_day_steps, names[it], NumberFormat.getIntegerInstance().format(steps?.optLong(it) ?: 0))
      }
      val training =
        if (done.isEmpty()) context.getString(R.string.home_widget_no_workouts)
        else context.getString(R.string.home_widget_trained, done.joinToString())
      return (listOf(training) + walked).joinToString(". ")
    }

    /**
     * The week as a row of letters, trained days filled and today ringed, with each day's steps
     * above its letter and only today's in the accent. Theme changes don't redraw a bitmap, so the
     * rest stays grey, which reads in both.
     */
    private fun chart(
      context: Context,
      trained: JSONArray?,
      steps: JSONArray?,
      goal: Long,
      today: Int,
      fill: Int,
    ): Bitmap {
      val scale = context.resources.displayMetrics.density
      val size = 19 * scale
      val gap = 1 * scale
      // Leaves room for today's ring and the rounding of the bitmap's size.
      val radius = 9 * scale
      val bars = if (steps == null) 0f else 40 * scale
      val bitmap = Bitmap.createBitmap(
        (7 * size + 6 * gap).toInt(),
        (bars + size).toInt(),
        Bitmap.Config.ARGB_8888,
      )
      val canvas = Canvas(bitmap)
      val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 10.5f * scale
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
      }
      val mark = Paint(Paint.ANTI_ALIAS_FLAG)
      val most = (0 until 7).maxOf { steps?.optLong(it) ?: 0 }.coerceAtLeast(goal).coerceAtLeast(1)
      val barWidth = 10 * scale
      val barSpace = bars - 4 * scale
      val letters = dayLetters()

      for (day in 0 until 7) {
        val x = size / 2 + day * (size + gap)
        val y = bars + size / 2
        val value = steps?.optLong(day) ?: 0
        if (value > 0 && day <= today) {
          mark.style = Paint.Style.FILL
          mark.color = if (day == today) fill else PAST_STEPS
          val height = (barSpace * value / most).coerceAtLeast(barWidth)
          val bar = RectF(x - barWidth / 2, barSpace - height, x + barWidth / 2, barSpace)
          canvas.drawRoundRect(bar, barWidth / 2, barWidth / 2, mark)
        }
        val done = trained?.optBoolean(day) == true
        if (done) {
          mark.style = Paint.Style.FILL
          mark.color = fill
          canvas.drawCircle(x, y, radius, mark)
        } else if (day == today) {
          mark.style = Paint.Style.STROKE
          mark.strokeWidth = 1 * scale
          mark.color = MUTED
          canvas.drawCircle(x, y, radius, mark)
        }
        text.color = if (done) Color.WHITE else MUTED
        canvas.drawText(letters[day], x, y - (text.ascent() + text.descent()) / 2, text)
      }
      return bitmap
    }
  }
}
