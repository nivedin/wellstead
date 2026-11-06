package expo.modules.homewidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

private const val WIDTH = 720
private const val HEIGHT = 360

/** The workout to do next, on the accent gradient. Tapping it starts the workout. */
class UpNextWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    manager.updateAppWidget(ids, views(context))
  }

  companion object {
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, UpNextWidget::class.java))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, views(context))
    }

    private fun views(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.home_widget_up_next)
      val data = WidgetStore.load(context)
      if (data == null) {
        // Nothing written yet: the app's name, and a way into the app to write it.
        views.setViewVisibility(R.id.home_widget_label, View.GONE)
        views.setTextViewText(R.id.home_widget_action, "Open")
        views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://", 1))
        return views
      }

      val upNext = data.getJSONObject("upNext")
      val colors = data.getJSONObject("colors")
      // A label like "Today" and a reason only held for the day they were written. A workout's next set still holds.
      val fresh = data.getLong("day") == startOfToday().timeInMillis
      val starting = upNext.getString("action") == "Start"
      val label = upNext.getString("label").let { if (fresh || it.isEmpty() || !starting) it else "Up Next" }
      val reason = upNext.textOrNull("reason").takeIf { fresh || !starting }

      views.setImageViewBitmap(R.id.home_widget_gradient, gradient(colors))
      views.setTextViewText(R.id.home_widget_label, label)
      views.setViewVisibility(R.id.home_widget_label, if (label.isEmpty()) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.home_widget_name, upNext.getString("name"))
      show(views, R.id.home_widget_exercises, upNext.textOrNull("exercises"))
      show(views, R.id.home_widget_reason, reason)
      views.setTextViewText(R.id.home_widget_action, upNext.getString("action"))
      views.setTextColor(R.id.home_widget_action, colors.color("fill"))
      views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, upNext.getString("url"), 1))
      return views
    }

    private fun show(views: RemoteViews, id: Int, text: String?) {
      views.setTextViewText(id, text)
      views.setViewVisibility(id, if (text == null) View.GONE else View.VISIBLE)
    }

    /** The app's hero gradient, without its grain: the accent's lights on near-black. */
    private fun gradient(colors: JSONObject): Bitmap {
      val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      canvas.drawColor(colors.color("base"))
      glow(canvas, 0f, HEIGHT * 0.7f, WIDTH * 0.75f, colors.color("left"), 1f)
      glow(canvas, WIDTH.toFloat(), HEIGHT * 0.4f, WIDTH * 0.65f, colors.color("right"), 1f)
      glow(canvas, WIDTH * 0.55f, HEIGHT * 1.35f, WIDTH * 0.5f, colors.color("low"), 0.35f)
      return bitmap
    }

    private fun glow(canvas: Canvas, x: Float, y: Float, radius: Float, color: Int, strength: Float) {
      val center = Color.argb((strength * 255).toInt(), Color.red(color), Color.green(color), Color.blue(color))
      val edge = Color.argb(0, Color.red(color), Color.green(color), Color.blue(color))
      val paint = Paint().apply { shader = RadialGradient(x, y, radius, center, edge, Shader.TileMode.CLAMP) }
      canvas.drawRect(0f, 0f, WIDTH.toFloat(), HEIGHT.toFloat(), paint)
    }
  }
}
