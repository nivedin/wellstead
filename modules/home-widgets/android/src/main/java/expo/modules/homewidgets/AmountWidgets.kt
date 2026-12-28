package expo.modules.homewidgets

import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.util.SizeF
import android.widget.RemoteViews
import java.text.NumberFormat

/** Weeks in a row, a plate for each. */
class StreakWidget : HomeWidget() {
  override fun views(moment: Moment, size: SizeF): RemoteViews =
    Stage.views(moment, size, "dailygoals://streak", R.layout.home_widget_streak) {
      val streak = moment.day?.streak ?: return@views
      paint(R.id.home_widget_picture) {
        behind(size.width - 56, size.height - 40, 100 * k, 0.9f)
        show(streak.picture, Laid(138 * k, size.width - 131 * k, size.height - 85 * k))
      }
      text(R.id.home_widget_count, streak.number.toString())
      text(R.id.home_widget_of, streak.unit)
      text(R.id.home_widget_line, streak.line)
      views.setTextColor(R.id.home_widget_line, look.accent)
    }
}

/** The day's protein: someone lit from their feet up, as far as the day's got. */
class ProteinWidget : HomeWidget() {
  override fun views(moment: Moment, size: SizeF): RemoteViews =
    amount(moment, size, HomeTap.Kind.protein, "Protein", "dailygoals://protein", moment.home?.data?.protein) { share ->
      val data = moment.home?.data ?: return@amount
      val tall = 146 * k
      val wide = tall * 264 / 832
      val top = (size.height - tall) / 2
      val line = top + tall * (1 - share)
      beside {
        show(Drawn(data.plain), Laid(wide, size.width - 14 - wide, top))
        if (share > 0) show(Drawn(data.lit), Laid(wide, size.width - 14 - wide, top, if (share >= 1) null else line + 0.04f * tall to line - 0.05f * tall))
      }
    }
}

/** The day's water: its bottle, as full as the day's got. */
class WaterWidget : HomeWidget() {
  override fun views(moment: Moment, size: SizeF): RemoteViews =
    amount(moment, size, HomeTap.Kind.water, "Water", "dailygoals://water", moment.home?.data?.water) { share ->
      // It's drawn for every twentieth of a day's water. Any at all shows.
      val level = if (share >= 1) 100 else (share * 20).toInt() * 5
      val shown = if (share > 0) level.coerceAtLeast(5) else 0
      val bottle = context.assets.open("bottle-${if (look.dark) "dark" else "light"}-$shown.webp").use(BitmapFactory::decodeStream)
      val tall = 124 * k
      val wide = tall * bottle.width / bottle.height
      beside { lay(bottle, Laid(wide, size.width - 8 * k - wide, (size.height - tall) / 2)) }
    }
}

/** What an amount's shown by, at the right, with the light behind it. */
private fun Stage.beside(draw: Canvas.() -> Unit) = paint(R.id.home_widget_picture, left = size.width - 36 - 84 * k) {
  behind(size.width - 36, 0.55f * size.height, 84 * k)
  draw()
}

/** Either: how much there's been, of how much, and one tap for more. */
private fun amount(
  moment: Moment, size: SizeF, kind: HomeTap.Kind, name: String, page: String, of: HomeData.Amount?, figure: Stage.(Float) -> Unit,
): RemoteViews = Stage.views(moment, size, page, R.layout.home_widget_amount) {
  val number = NumberFormat.getIntegerInstance()
  val amount = moment.home?.amount(kind, moment.now) ?: 0
  val share = share(amount, of?.goal ?: 0)
  figure(share)
  text(R.id.home_widget_label, name)
  text(R.id.home_widget_name, number.format(amount).takeIf { kind == HomeTap.Kind.protein })
  text(R.id.home_widget_large, number.format(amount).takeIf { kind == HomeTap.Kind.water })
  text(R.id.home_widget_line, of?.takeIf { it.goal > 0 }?.let { "of ${number.format(it.goal)} ${it.unit}" })
  tick(R.id.home_widget_tick, share >= 1)
  if (share >= 1) views.setTextColor(R.id.home_widget_line, look.accent)
  show(R.id.home_widget_button, of != null)
  if (of == null) return@views
  text(R.id.home_widget_action, "${number.format(of.more)} ${of.unit}")
  views.setContentDescription(R.id.home_widget_button, "Log ${of.more} ${of.unit}")
  views.setOnClickPendingIntent(R.id.home_widget_button, WidgetReceiver.log(moment.context, kind, of.more))
}
