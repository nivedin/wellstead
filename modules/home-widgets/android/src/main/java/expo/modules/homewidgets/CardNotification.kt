package expo.modules.homewidgets

import android.app.Notification
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.drawable.IconCompat
import java.time.Instant

internal const val WORKOUT = "workout"
internal const val REST_OVER = "rest-over"

/** How long one no one comes back to stays up: as long as an iPhone's. */
private const val LONGEST = 8 * 3_600_000L

/** A workout as a notification: from Android 16 a Live Update, at the top of the lock screen and by the clock. */
internal class Card(private val context: Context, memory: CardMemory, private val now: Long) {
  private val plan = memory.plan
  private val state = memory.state
  private val set = plan.sets[state.at]

  /** `loud` as it says a time is up. */
  fun build(loud: Boolean = false): Notification {
    val over = state.phase == CardState.Phase.rest && state.over(now)
    val card = base(if (loud) REST_OVER else WORKOUT)
      .setDeleteIntent(CardReceiver.intent(context, CardReceiver.DISMISS))
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setOngoing(true)
      .setRequestPromotedOngoing(true)
      .setOnlyAlertOnce(!loud)
      .setSilent(!loud)
      .setLocalOnly(true)
      .setTimeoutAfter(LONGEST)
    sets()?.let(card::setStyle)
    when {
      state.phase == CardState.Phase.held -> {
        card.setContentTitle(set.lift).setContentText(told(set.place, set.load)).counts(state.from, down = false)
        card.addAction(button("Stop", CardTap.Kind.stop))
      }
      state.phase == CardState.Phase.rest && !over -> {
        card.setContentTitle("Rest, then ${set.load.ifEmpty { set.lift }}")
          .setContentText(if (set.fresh && set.load.isNotEmpty()) set.lift else set.place)
          .counts(state.to, down = true)
        card.addAction(button("+15 s", CardTap.Kind.more)).addAction(button("Skip", CardTap.Kind.skip))
      }
      over -> {
        card.setContentTitle("Rest over").setContentText(told(set.lift, set.load)).setShowWhen(false).setShortCriticalText("Rest over")
        card.addAction(next())
      }
      else -> {
        // The line that has the clock has room for so much. What's to be lifted is never cut short.
        val whole = told(set.lift, set.load)
        if (whole.length <= FIRST) card.setContentTitle(whole).setContentText(set.place)
        else card.setContentTitle(set.lift).setContentText(told(set.load, set.place))
        card.counts(plan.startedAt, down = false).addAction(next())
      }
    }
    return timed(card.build(), over)
  }

  /** From Android 17 a rest's time, or a hold's, is shown large, and in place of the small one. */
  private fun timed(card: Notification, over: Boolean): Notification {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.CINNAMON_BUN || state.phase == CardState.Phase.set || over) return card
    val chronometer = Notification.Metric.TimeDifference.FORMAT_CHRONOMETER
    val time =
      if (state.phase == CardState.Phase.held) Notification.Metric.TimeDifference.forStopwatch(Instant.ofEpochMilli(state.from), chronometer)
      else Notification.Metric.TimeDifference.forTimer(Instant.ofEpochMilli(state.to), chronometer)
    val under = card.extras.getCharSequence(Notification.EXTRA_TEXT) ?: ""
    return Notification.Builder.recoverBuilder(context, card)
      .setShowWhen(false)
      .setUsesChronometer(false)
      .setStyle(Notification.MetricStyle().addMetric(Notification.Metric(time, under)).setCriticalMetric(0))
      .build()
  }

  /** What the card says once a time is up, where there's no card to say it. */
  fun alert(alert: CardAlert): Notification {
    val said = base(REST_OVER).setContentTitle(alert.title).setContentText(alert.body).setAutoCancel(true)
    if (state.phase == CardState.Phase.rest) said.addAction(next())
    return said.build()
  }

  private fun base(channel: String): NotificationCompat.Builder {
    channels(context)
    return NotificationCompat.Builder(context, channel)
      .setSmallIcon(markOf(context))
      .setColor(colour(plan.accent))
      .setLargeIcon(set.picture.closeUp(context))
      .setContentIntent(openLink(context, "dailygoals://workout"))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
  }

  /** A clock by the app's name, which the phone runs by itself. */
  private fun NotificationCompat.Builder.counts(from: Long, down: Boolean) =
    setWhen(from).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(down)

  private fun told(vararg words: String) = words.filter { it.isNotEmpty() }.joinToString(" · ")

  private fun button(words: String, kind: CardTap.Kind) =
    NotificationCompat.Action.Builder(null, words, CardReceiver.intent(context, kind.name, set.id)).build()

  /** What there's to do next. */
  private fun next(): NotificationCompat.Action = when (set.does) {
    CardSet.Does.log -> button(set.action, CardTap.Kind.log)
    CardSet.Does.hold -> button(set.action, CardTap.Kind.hold)
    CardSet.Does.open -> NotificationCompat.Action.Builder(null, set.action, openLink(context, "dailygoals://workout")).build()
  }

  /** The lift's sets as parts of a bar, with a plate where they've got to. Past what the phone can part, it's all one. */
  private fun sets(): NotificationCompat.Style? {
    if (set.among == 0 || Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) return null
    val accent = colour(plan.accent)
    val parts = if (set.among <= PARTS) List(set.among) { 1 } else listOf(set.among)
    return NotificationCompat.ProgressStyle()
      .setProgressSegments(parts.map { NotificationCompat.ProgressStyle.Segment(it * 100).setColor(accent) })
      .setProgress(set.before * 100)
      .setProgressTrackerIcon(IconCompat.createWithBitmap(disc()))
  }

  private fun disc(): Bitmap {
    val dots = context.resources.displayMetrics.density
    val hot = colour(plan.hot)
    return Bitmap.createBitmap((22 * dots).toInt(), (22 * dots).toInt(), Bitmap.Config.ARGB_8888).also {
      Canvas(it).apply {
        scale(dots, dots)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = hot }
        drawCircle(11f, 11f, 10f, paint)
        drawCircle(11f, 11f, 6.4f, Paint(paint).apply { color = ColorUtils.blendARGB(hot, Color.BLACK, 0.4f); style = Paint.Style.STROKE; strokeWidth = 1.5f })
        drawCircle(11f, 11f, 2.1f, Paint(paint).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
      }
    }
  }

  private companion object {
    /** The most parts Android 16 draws. */
    const val PARTS = 10

    /** The most letters the first line has room for beside its clock. */
    const val FIRST = 25
  }
}

private fun channels(context: Context) {
  val manager = NotificationManagerCompat.from(context)
  // What the workout had before was called that.
  manager.deleteNotificationChannel("rest-countdown")
  manager.createNotificationChannelsCompat(
    listOf(
      // Default importance: lock screens hide low-importance notifications. The sound stays off.
      NotificationChannelCompat.Builder(WORKOUT, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        .setName("Workout").setSound(null, null).setVibrationEnabled(false).setShowBadge(false).build(),
      NotificationChannelCompat.Builder(REST_OVER, NotificationManagerCompat.IMPORTANCE_HIGH)
        .setName("Rest Over").setVibrationEnabled(true).setShowBadge(false).build(),
    ),
  )
}

/** The app's mark, as its other notifications have it. */
internal fun markOf(context: Context): Int {
  val app = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
  return app.metaData?.getInt("expo.modules.notifications.default_notification_icon")?.takeIf { it != 0 } ?: app.icon
}
