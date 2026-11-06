package expo.modules.homewidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.widget.RemoteViews
import org.json.JSONArray
import java.util.Calendar

private const val DAYS = "MTWTFSS"
private val MUTED = Color.parseColor("#8E8E93")

/** This week's workouts and the week streak. Tapping it opens Profile. */
class WeekWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    manager.updateAppWidget(ids, views(context))
  }

  companion object {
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
      val monday = (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -dayOfWeek(today)) }
      // A new week starts empty, even if the app hasn't run since.
      val current = week?.takeIf { it.getLong("start") == monday.timeInMillis }

      views.setTextViewText(R.id.home_widget_count, (current?.getInt("count") ?: 0).toString())
      views.setTextViewText(R.id.home_widget_streak, (week?.getInt("streak") ?: 0).toString())
      val fill = data?.getJSONObject("colors")?.color("fill") ?: MUTED
      views.setImageViewBitmap(
        R.id.home_widget_days,
        days(context, current?.getJSONArray("days"), dayOfWeek(today), fill),
      )
      views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://profile", 2))
      return views
    }

    /** The week as a row of letters: trained days filled, today ringed. Grey reads in both themes. */
    private fun days(context: Context, trained: JSONArray?, today: Int, fill: Int): Bitmap {
      val scale = context.resources.displayMetrics.density
      val size = 19 * scale
      val gap = 1 * scale
      val radius = 9.5f * scale
      val bitmap = Bitmap.createBitmap(
        (7 * size + 6 * gap).toInt(),
        size.toInt(),
        Bitmap.Config.ARGB_8888,
      )
      val canvas = Canvas(bitmap)
      val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 10.5f * scale
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
      }
      val mark = Paint(Paint.ANTI_ALIAS_FLAG)

      for (day in 0 until 7) {
        val x = size / 2 + day * (size + gap)
        val y = size / 2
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
