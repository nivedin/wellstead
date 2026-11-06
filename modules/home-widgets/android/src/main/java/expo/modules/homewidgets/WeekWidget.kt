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
import java.text.NumberFormat

private const val DAYS = "MTWTFSS"
private val MUTED = Color.parseColor("#8E8E93")
private val PAST_STEPS = Color.argb(140, 142, 142, 147)

/** This week's workouts and the week streak. Tapping it opens Profile. */
class WeekWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    manager.updateAppWidget(ids, views(context))
  }

  override fun onEnabled(context: Context) = StepsWorker.schedule(context)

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

    private fun views(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.home_widget_week)
      val data = WidgetStore.load(context)
      val week = data?.getJSONObject("week")
      val today = startOfToday()
      val monday = startOfWeek(today)
      // A new week starts empty, even if the app hasn't run since.
      val current = week?.takeIf { it.getLong("start") == monday.timeInMillis }

      views.setTextViewText(R.id.home_widget_count, (current?.getInt("count") ?: 0).toString())
      views.setTextViewText(R.id.home_widget_streak, (week?.getInt("streak") ?: 0).toString())
      val fill = data?.getJSONObject("colors")?.color("fill") ?: MUTED
      val steps = WidgetStore.steps(context, monday.timeInMillis)
      val todayIndex = dayOfWeek(today)
      views.setViewVisibility(R.id.home_widget_steps_row, if (steps == null) View.GONE else View.VISIBLE)
      if (steps != null) {
        views.setTextViewText(
          R.id.home_widget_steps,
          NumberFormat.getIntegerInstance().format(steps.optLong(todayIndex)),
        )
      }
      views.setImageViewBitmap(
        R.id.home_widget_days,
        chart(context, current?.getJSONArray("days"), steps, week?.optLong("stepGoal") ?: 0, todayIndex, fill),
      )
      views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://profile", 2))
      return views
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
        canvas.drawText(DAYS[day].toString(), x, y - (text.ascent() + text.descent()) / 2, text)
      }
      return bitmap
    }
  }
}
