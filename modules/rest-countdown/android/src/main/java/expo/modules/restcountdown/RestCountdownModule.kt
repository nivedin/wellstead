package expo.modules.restcountdown

import android.app.PendingIntent
import android.content.Context
import android.graphics.Color
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "rest-countdown"
private const val NOTIFICATION = 1

/** A silent notification that counts down to the end of rest, including on the lock screen. */
class RestCountdownModule : Module() {
  private var color = Color.parseColor("#8C1D40")

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RestCountdown")

    Function("show") { endsAt: Double -> show(endsAt.toLong()) }

    Function("hide") { NotificationManagerCompat.from(context).cancel(NOTIFICATION) }

    Function("setColor") { hex: String -> color = Color.parseColor(hex) }
  }

  private fun show(endsAt: Long) {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return

    // Default importance: lock screens hide low-importance notifications. The sound stays off.
    manager.createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        .setName("Rest Timer")
        .setSound(null, null)
        .setVibrationEnabled(false)
        .build()
    )

    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.rest_countdown_icon)
      .setColor(color)
      .setContentTitle("Rest")
      .setContentIntent(
        PendingIntent.getActivity(
          context,
          0,
          open,
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
      )
      .setWhen(endsAt)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setTimeoutAfter(maxOf(endsAt - System.currentTimeMillis(), 1))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .build()

    manager.notify(NOTIFICATION, notification)
  }
}
