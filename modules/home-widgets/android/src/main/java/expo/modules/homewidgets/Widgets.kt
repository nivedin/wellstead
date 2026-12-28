package expo.modules.homewidgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.widget.RemoteViews
import java.util.Calendar
import java.util.concurrent.Executors

/** All of the widgets there are on the home screen, kept to the day it is and to what's known. */
internal object Widgets {
  private val all = listOf(UpNextWidget(), WeekWidget(), StreakWidget(), ProteinWidget(), WaterWidget())
  private val thread = Executors.newSingleThreadExecutor()

  /** Draws them again, or only those of one kind. One at a time, so that the last drawn knows the latest. */
  @Synchronized
  fun refresh(context: Context, only: Class<out HomeWidget>? = null) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val moment by lazy { Moment(context) }
    var placed = false
    for (widget in all) {
      val ids = manager.getAppWidgetIds(ComponentName(context, widget.javaClass))
      if (ids.isNotEmpty()) placed = true
      if (only == null || widget.javaClass == only) for (id in ids) draw(widget, moment, manager, id)
    }
    if (placed) atMidnight(context)
  }

  private fun draw(widget: HomeWidget, moment: Moment, manager: AppWidgetManager, id: Int) {
    val context = moment.context
    try {
      val sizes = sizesOf(context, manager, id)
      val views =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) RemoteViews(sizes.associateWith { widget.views(moment, it) })
        else sizes.map { widget.views(moment, it) }.let { (portrait, landscape) -> RemoteViews(landscape, portrait) }
      manager.updateAppWidget(id, views)
    } catch (error: Exception) {
      Log.w("HomeWidgets", "Could not draw a widget", error)
    }
  }

  /** What it may be shown at, in dp: upright, and with the phone on its side. */
  private fun sizesOf(context: Context, manager: AppWidgetManager, id: Int): List<SizeF> {
    val options = manager.getAppWidgetOptions(id)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION")
      val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)?.filter { it.width > 0 && it.height > 0 }
      if (!sizes.isNullOrEmpty()) return sizes.distinct()
    }
    fun side(key: String) = options.getInt(key).toFloat().takeIf { it > 0 } ?: 176f
    val portrait = SizeF(side(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), side(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))
    val landscape = SizeF(side(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), side(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return listOf(portrait, landscape)
    return listOf(if (context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE) landscape else portrait)
  }

  /** The day changes on them with it, once the phone's next awake: to the second, or within the least the phone allows. */
  private fun atMidnight(context: Context) {
    val midnight = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 1)
    }
    val wake = PendingIntent.getBroadcast(context, 0, Intent(context, WidgetReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    if (alarms.exact()) alarms.setExact(AlarmManager.RTC, midnight.timeInMillis, wake)
    else alarms.setWindow(AlarmManager.RTC, midnight.timeInMillis, 10 * 60_000, wake)
  }

  /** Off the main thread, with the phone holding the app awake until it's done. */
  fun work(receiver: BroadcastReceiver, task: () -> Unit) {
    val pending = receiver.goAsync()
    thread.execute {
      try {
        task()
      } catch (error: Exception) {
        Log.w("HomeWidgets", "Could not update the widgets", error)
      } finally {
        pending?.finish()
      }
    }
  }
}

/** One of the widgets. The phone knows those placed by their class's name, so it stays. */
abstract class HomeWidget : AppWidgetProvider() {
  internal abstract fun views(moment: Moment, size: SizeF): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = Widgets.work(this) { Widgets.refresh(context, javaClass) }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    Widgets.work(this) { Widgets.refresh(context, javaClass) }
}

/** The day changing, by itself or by hand, and what's logged on a widget. */
class WidgetReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Widgets.work(this) {
    if (intent.action != LOG) return@work Widgets.refresh(context)
    val kind = HomeTap.Kind.valueOf(intent.getStringExtra(KIND) ?: return@work)
    WidgetStore.log(context, kind, intent.getIntExtra(AMOUNT, 0))
    Widgets.refresh(context, if (kind == HomeTap.Kind.protein) ProteinWidget::class.java else WaterWidget::class.java)
  }

  internal companion object {
    private const val LOG = "log"
    private const val KIND = "kind"
    private const val AMOUNT = "amount"

    fun log(context: Context, kind: HomeTap.Kind, amount: Int): PendingIntent = PendingIntent.getBroadcast(
      context, 1 + kind.ordinal,
      Intent(context, WidgetReceiver::class.java).setAction(LOG).putExtra(KIND, kind.name).putExtra(AMOUNT, amount),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
