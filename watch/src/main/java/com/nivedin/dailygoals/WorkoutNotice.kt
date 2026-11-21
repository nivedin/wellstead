package com.nivedin.dailygoals

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status

private const val CHANNEL = "workout"

/** Marks the workout as ongoing, so the watch offers it back after the screen sleeps. */
object WorkoutNotice {
  /** Also the heart's foreground service's, so the workout has one notice however it's kept going. */
  const val ID = 1

  fun show(context: Context, workout: Workout) {
    context.getSystemService(NotificationManager::class.java).notify(ID, build(context, workout))
  }

  fun build(context: Context, workout: Workout): Notification {
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL, context.getString(R.string.channel_workout), NotificationManager.IMPORTANCE_LOW),
    )
    val open = PendingIntent.getActivity(
      context,
      0,
      Intent(context, MainActivity::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_notification)
      .setContentTitle(workout.name)
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setContentIntent(open)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
    // On the watch face: rest counting down, or else the workout's clock. Both count from boot.
    val now = System.currentTimeMillis()
    val sinceBoot = SystemClock.elapsedRealtime()
    val rest = workout.restEndsAt?.takeIf { it > now }
    val time =
      if (rest != null) Status.TimerPart(sinceBoot + rest - now)
      else Status.StopwatchPart(sinceBoot - (now - workout.startedAt).coerceAtLeast(0))
    OngoingActivity.Builder(context, ID, notification)
      .setStaticIcon(R.drawable.ic_notification)
      .setTouchIntent(open)
      .setStatus(Status.Builder().addTemplate("#time#").addPart("time", time).build())
      .build()
      .apply(context)
    return notification.build()
  }

  fun hide(context: Context) {
    context.getSystemService(NotificationManager::class.java).cancel(ID)
  }
}
