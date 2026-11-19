package expo.modules.homewidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.os.Build
import android.os.Bundle
import android.util.Size
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

// The gradient is all blur and the widget stretches it, so it's drawn far smaller than it's shown.
private const val WIDTH = 180
private const val HEIGHT = 90

// The widget's corners, as in `home_widget_hero.xml`.
private const val CORNER_DP = 24f
private val BASE = Color.parseColor("#14050B")

/** The workout to do next, on the accent gradient. Tapping it starts the workout. */
class UpNextWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context, manager, ids)

  // Before Android 12 the gradient is drawn to the widget's shape, so a new shape needs a new one.
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    update(context, manager, intArrayOf(id))

  companion object {
    // Nearly every update has the colours of the one before.
    @Volatile private var drawn: Pair<String, Bitmap>? = null

    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      update(context, manager, manager.getAppWidgetIds(ComponentName(context, UpNextWidget::class.java)))
    }

    private fun update(context: Context, manager: AppWidgetManager, ids: IntArray) {
      for (id in ids) manager.updateAppWidget(id, views(context, shape(context, manager, id)))
    }

    /** Whatever goes wrong with what's stored, as after an update that changed it, the widget still opens the app. */
    private fun views(context: Context, shape: Size?): RemoteViews =
      try {
        filled(context, shape)
      } catch (_: Exception) {
        empty(context)
      }

    /** Nothing to show yet: the app's name, and a way into the app to write it. */
    private fun empty(context: Context) = RemoteViews(context.packageName, R.layout.home_widget_up_next).apply {
      setViewVisibility(R.id.home_widget_label, View.GONE)
      setTextViewText(R.id.home_widget_action, "Open")
      setOnClickPendingIntent(R.id.home_widget_root, openLink(context, "dailygoals://", 1))
    }

    private fun filled(context: Context, shape: Size?): RemoteViews {
      val data = WidgetStore.load(context) ?: return empty(context)
      val upNext = data.optJSONObject("upNext") ?: return empty(context)
      val views = RemoteViews(context.packageName, R.layout.home_widget_up_next)
      val colors = data.optJSONObject("colors") ?: JSONObject()
      // A label like "Today" and a reason only held for the day they were written. A workout's next set still holds.
      val fresh = data.optLong("day") == startOfToday().timeInMillis
      val action = upNext.optString("action", "Start")
      val starting = action == "Start"
      val label = upNext.optString("label").let { if (fresh || it.isEmpty() || !starting) it else "Up Next" }
      val reason = upNext.textOrNull("reason").takeIf { fresh || !starting }

      views.setImageViewBitmap(R.id.home_widget_gradient, gradient(colors, shape, context.resources.displayMetrics.density))
      views.setTextViewText(R.id.home_widget_label, label)
      views.setViewVisibility(R.id.home_widget_label, if (label.isEmpty()) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.home_widget_name, upNext.optString("name", context.getString(R.string.home_widget_app)))
      show(views, R.id.home_widget_exercises, upNext.textOrNull("exercises"))
      show(views, R.id.home_widget_reason, reason)
      views.setTextViewText(R.id.home_widget_action, action)
      colors.color("fill")?.let { views.setTextColor(R.id.home_widget_action, it) }
      views.setOnClickPendingIntent(R.id.home_widget_root, openLink(context, upNext.optString("url", "dailygoals://"), 1))
      return views
    }

    private fun show(views: RemoteViews, id: Int, text: String?) {
      views.setTextViewText(id, text)
      views.setViewVisibility(id, if (text == null) View.GONE else View.VISIBLE)
    }

    /**
     * The widget's size in dp where the gradient has to round its own corners: before Android 12
     * a widget can't clip to its outline. Null from then on.
     */
    private fun shape(context: Context, manager: AppWidgetManager, id: Int): Size? {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return null
      val options = manager.getAppWidgetOptions(id)
      val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
      val width = options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH)
      val height = options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
      return if (width > 0 && height > 0) Size(width, height) else Size(WIDTH, HEIGHT)
    }

    /** The app's hero gradient, without its grain: the accent's lights on near-black. */
    private fun gradient(colors: JSONObject, shape: Size?, density: Float): Bitmap {
      val key = "$colors $shape"
      drawn?.let { (was, bitmap) -> if (was == key) return bitmap }
      // To a shape, at half the screen's sharpness: enough for a corner, which is the only edge in it.
      val scale = density / 2
      val width = if (shape == null) WIDTH else (shape.width * scale).toInt().coerceAtLeast(1)
      val height = if (shape == null) HEIGHT else (shape.height * scale).toInt().coerceAtLeast(1)
      val base = colors.color("base") ?: BASE
      val square = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(square)
      canvas.drawColor(base)
      glow(canvas, 0f, height * 0.7f, width * 0.75f, colors.color("left") ?: base, 1f)
      // Held back from full: the light accents' right glow is pale enough to wash out the text over it.
      glow(canvas, width.toFloat(), height * 0.4f, width * 0.65f, colors.color("right") ?: base, 0.7f)
      glow(canvas, width * 0.55f, height * 1.35f, width * 0.5f, colors.color("low") ?: base, 0.35f)
      val bitmap = if (shape == null) square else rounded(square, CORNER_DP * scale)
      drawn = key to bitmap
      return bitmap
    }

    private fun glow(canvas: Canvas, x: Float, y: Float, radius: Float, color: Int, strength: Float) {
      val center = Color.argb((strength * 255).toInt(), Color.red(color), Color.green(color), Color.blue(color))
      val edge = Color.argb(0, Color.red(color), Color.green(color), Color.blue(color))
      val paint = Paint().apply { shader = RadialGradient(x, y, radius, center, edge, Shader.TileMode.CLAMP) }
      canvas.drawRect(0f, 0f, canvas.width.toFloat(), canvas.height.toFloat(), paint)
    }

    private fun rounded(square: Bitmap, radius: Float): Bitmap {
      val bitmap = Bitmap.createBitmap(square.width, square.height, Bitmap.Config.ARGB_8888)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = BitmapShader(square, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
      }
      Canvas(bitmap).drawRoundRect(RectF(0f, 0f, square.width.toFloat(), square.height.toFloat()), radius, radius, paint)
      return bitmap
    }
  }
}
