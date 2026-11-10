package com.nivedin.dailygoals

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator

/** Buzzes when rest ends, with the screen off or the app closed. */
class RestAlarm : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val buzz = VibrationEffect.createWaveform(longArrayOf(0, 200, 120, 200, 120, 400), -1)
    val vibrator = context.getSystemService(Vibrator::class.java)
    // As an alarm, so it still buzzes where touch feedback is turned down or off.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      vibrator.vibrate(buzz, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    } else {
      @Suppress("DEPRECATION")
      vibrator.vibrate(buzz, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
    }
    // The watch face goes back from the rest to the workout's clock.
    Store.workout.value?.let { WorkoutNotice.show(context, it) }
  }

  companion object {
    private fun intent(context: Context) = PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, RestAlarm::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Null clears it. Setting it again replaces it, so this can follow every change. */
    fun set(context: Context, at: Long?) {
      val alarms = context.getSystemService(AlarmManager::class.java)
      if (at == null || at <= System.currentTimeMillis()) {
        alarms.cancel(intent(context))
      } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(context))
      } else {
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(context))
      }
    }
  }
}
