package expo.modules.homewidgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import kotlin.math.roundToInt

private val INK = colour("#34343C")

/** The colours a widget's drawn in, dark or light, that its layouts can't know: those of the accent, and of its pictures. */
internal class Look(val dark: Boolean, shades: HomeData.Shades?) {
  val accent = colour(shades?.accent ?: if (dark) "#E0607E" else "#8C1D40")
  val hot = colour(shades?.hot ?: if (dark) "#FF3D6E" else "#C2224F")

  /** The light behind someone. There's none in the light. */
  val pool: Int? = if (dark) colour(shades?.pool ?: "#78545C") else null
  val text = if (dark) Color.WHITE else colour("#131316")
  val second = if (dark) Color.WHITE.faded(0.64f) else INK.faded(0.82f)
  val faint = if (dark) Color.WHITE.faded(0.24f) else INK.faded(0.26f)
  val bar = if (dark) Color.WHITE.faded(0.30f) else INK.faded(0.26f)
}

/** What's known as a widget's drawn. */
internal class Moment(val context: Context, val now: Long = System.currentTimeMillis()) {
  val home: Home? = WidgetStore.read(context)
  val day: HomeDay? = home?.day(now)

  /** The workout under way. */
  val card: CardMemory? = CardKeeper.last(context)
}

/** A widget of so many dp, in the dark or the light, and the parts it's made of. */
internal class Stage(val moment: Moment, val look: Look, val size: SizeF, layout: Int) {
  val context get() = moment.context
  val views = RemoteViews(context.packageName, layout)

  /** The phone's own dots to each dp. A canvas has a `density` too, of another kind. */
  private val dots = context.resources.displayMetrics.density

  /** A picture so many dp large, drawn in dp. */
  fun still(width: Float, height: Float, draw: Canvas.() -> Unit): Bitmap =
    Bitmap.createBitmap((width * dots).roundToInt().coerceAtLeast(1), (height * dots).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888).also {
      it.density = context.resources.displayMetrics.densityDpi
      Canvas(it).apply { scale(dots, dots) }.draw()
    }

  /** A part of the widget as a picture, in the widget's own dp: from `left` to its right edge, `top` to `foot`. */
  fun paint(id: Int, left: Float = 0f, top: Float = 0f, foot: Float = size.height, draw: Canvas.() -> Unit) {
    val from = left.coerceAtLeast(0f)
    views.setImageViewBitmap(id, still(size.width - from, foot.coerceAtMost(size.height) - top) {
      translate(-from, -top)
      // From Android 12 the phone rounds a widget's corners, and all that's in them.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        clipPath(Path().apply { addRoundRect(0f, 0f, size.width, size.height, CORNER, CORNER, Path.Direction.CW) })
      }
      draw()
    })
  }

  /** Someone, or something, with the light behind them. */
  fun Canvas.show(picture: Drawn, laid: Laid) {
    picture.read(context, look.dark, laid.width * dots)?.let { lay(it, laid, picture.from) }
  }

  fun Canvas.behind(x: Float, y: Float, radius: Float, strength: Float = 1f) {
    look.pool?.let { pool(it, x, y, radius, strength) }
  }

  fun text(id: Int, text: String?) {
    views.setTextViewText(id, text)
    show(id, text != null)
  }

  /** Text of so many dp. */
  fun sized(id: Int, dp: Float) = views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, dp)

  /** What's in it ends so many dp before its right edge, and its bottom. */
  fun inset(id: Int, right: Float, bottom: Float = 0f) = views.setViewPadding(id, 0, 0, (right * dots).roundToInt(), (bottom * dots).roundToInt())

  fun show(id: Int, shown: Boolean = true) = views.setViewVisibility(id, if (shown) View.VISIBLE else View.GONE)

  /** A tick, in the accent. */
  fun tick(id: Int, shown: Boolean = true) {
    show(id, shown)
    views.setInt(id, "setColorFilter", look.accent)
  }

  fun link(id: Int, url: String) = views.setOnClickPendingIntent(id, openLink(context, url))

  /** A name with the time since, which runs. */
  fun since(id: Int, name: String, from: Long) {
    show(id)
    views.setChronometer(id, SystemClock.elapsedRealtime() - (moment.now - from), "${name.replace("%", "%%")} · %s", true)
  }

  /** The bar along the foot, hot as far as a workout's sets are done. */
  fun heat(id: Int, share: Float?) {
    show(id, share != null)
    if (share == null) return
    paint(id, top = size.height - HEAT) {
      val foot = size.height
      drawRect(0f, foot - 3, size.width, foot, Paint().apply { color = look.faint })
      if (share <= 0) return@paint
      val hot = RectF(-4f, foot - 3, size.width * share, foot)
      drawRoundRect(hot, 2f, 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.hot; maskFilter = BlurMaskFilter(5f, BlurMaskFilter.Blur.NORMAL) })
      drawRoundRect(hot, 2f, 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.hot })
    }
  }

  companion object {
    /** A widget's corners before Android 12, as in `dimens.xml`. */
    private const val CORNER = 28f

    /** How far up the bar's light reaches. */
    private const val HEAT = 18f

    /** All of a widget: what's drawn for the dark and for the light, of which the phone shows the one it's in. */
    fun views(moment: Moment, size: SizeF, link: String, layout: Int, draw: Stage.() -> Unit): RemoteViews {
      val context = moment.context
      return RemoteViews(context.packageName, R.layout.home_widget).apply {
        for ((id, dark) in listOf(R.id.home_widget_light to false, R.id.home_widget_dark to true)) {
          val look = Look(dark, moment.home?.data?.let { if (dark) it.dark else it.light })
          // The phone may draw this over the last one.
          removeAllViews(id)
          addView(id, Stage(moment, look, size, layout).apply(draw).views)
        }
        setOnClickPendingIntent(android.R.id.background, openLink(context, link))
      }
    }
  }
}

/** The phone's own type at a weight, for what's drawn rather than laid out. */
internal fun type(size: Float, weight: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
  textSize = size
  typeface = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) Typeface.create(Typeface.DEFAULT, weight, false) else Typeface.DEFAULT_BOLD
}

/** Opens a link in the app, as any would. One that starts a workout takes the key only the app's own widgets have. */
internal fun openLink(context: Context, url: String): PendingIntent {
  val link = Uri.parse(url)
  val keyed = if (link.host == "start") link.buildUpon().appendQueryParameter("key", WidgetStore.startKey(context)).build() else link
  return PendingIntent.getActivity(
    context, 0, Intent(Intent.ACTION_VIEW, keyed).setPackage(context.packageName), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
}
