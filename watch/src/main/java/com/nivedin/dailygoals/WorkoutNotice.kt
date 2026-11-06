package com.nivedin.dailygoals

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity

private const val CHANNEL = "workout"
private const val ID = 1

/** Marks the workout as ongoing, so the watch offers it back after the screen sleeps. */
object WorkoutNotice {
  fun show(context: Context, workout: Workout) {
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
    OngoingActivity.Builder(context, ID, notification)
      .setStaticIcon(R.drawable.ic_notification)
      .setTouchIntent(open)
      .build()
      .apply(context)
    manager.notify(ID, notification.build())
  }

  fun hide(context: Context) {
    context.getSystemService(NotificationManager::class.java).cancel(ID)
  }
}
