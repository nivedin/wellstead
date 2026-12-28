package expo.modules.homewidgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import java.io.File
import kotlin.math.max

/** Where a picture lies in its place: how wide all of it is, and where it fades, from full to gone. */
internal class Laid(val width: Float, val left: Float = 0f, val top: Float = 0f, val fade: Pair<Float, Float>? = null)

private val smooth = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)

/** The picture, no larger than twice what's needed across. Of the two it comes in, the one for the dark or the light. */
internal fun Drawn.read(context: Context, dark: Boolean, across: Float): Bitmap? {
  if (name.isEmpty()) return null
  return decode(File(context.filesDir, "pictures/" + name.replace("*", if (dark) "dark" else "light")).path, across)
}

private fun decode(path: String, across: Float): Bitmap? {
  val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeFile(path, options)
  options.inJustDecodeBounds = false
  options.inSampleSize = 1
  while (options.outWidth / (options.inSampleSize * 2) >= across) options.inSampleSize *= 2
  return BitmapFactory.decodeFile(path, options)
}

/** The picture in its place, `from` down it. */
internal fun Canvas.lay(picture: Bitmap, laid: Laid, from: Double = 0.0) {
  val height = laid.width * picture.height / picture.width
  val top = laid.top - from.toFloat() * height
  val place = RectF(laid.left, top, laid.left + laid.width, top + height)
  val (full, gone) = laid.fade ?: return drawBitmap(picture, null, place, smooth)
  val layer = saveLayer(place, null)
  drawBitmap(picture, null, place, smooth)
  drawRect(place, Paint().apply {
    shader = LinearGradient(0f, full, 0f, gone, Color.BLACK, Color.TRANSPARENT, Shader.TileMode.CLAMP)
    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
  })
  restoreToCount(layer)
}

/** A light behind someone. */
internal fun Canvas.pool(colour: Int, x: Float, y: Float, radius: Float, strength: Float = 1f) {
  drawCircle(x, y, radius, Paint().apply {
    isDither = true
    shader = RadialGradient(x, y, radius, colour.faded(0.42f * strength), colour.faded(0f), Shader.TileMode.CLAMP)
  })
}

internal fun colour(hex: String): Int = Color.parseColor(hex)

internal fun Int.faded(by: Float): Int = Color.argb((by * 255).toInt(), Color.red(this), Color.green(this), Color.blue(this))

/** What's lit in it, close up on black, for beside a notification. */
internal fun Drawn.closeUp(context: Context): Bitmap? {
  val picture = read(context, true, 600f) ?: return null
  return Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888).also {
    Canvas(it).apply { drawColor(Color.BLACK) }.lay(picture, Laid(width = 600f, left = -150f, top = -200f), from)
  }
}
