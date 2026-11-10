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
    buzz(context, longArrayOf(0, 200, 120, 200, 120, 400))
    Store.alarmed()
    // The watch face goes back from the rest to the workout's clock.
    Store.workout.value?.let { WorkoutNotice.show(context, it) }
  }

  companion object {
    /** Null clears it. Setting it again replaces it, so this can follow every change. */
    fun set(context: Context, at: Long?) = setAlarm(context, RestAlarm::class.java, at)
  }
}

/**
 * Buzzes when a stopwatch reaches the time its set had, with the screen off or the app closed. The
 * page says so too while it's lit, in case the alarm comes late, and whichever is first is the only one.
 */
class StopwatchAlarm : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val workout = Store.workout.value ?: return
    val at = workout.stopwatchReachesAt() ?: return
    if (at <= System.currentTimeMillis()) workout.stopwatch?.let { reached(context, it) }
    Store.alarmed()
  }

  companion object {
    private var told: Stopwatch? = null

    fun set(context: Context, at: Long?) = setAlarm(context, StopwatchAlarm::class.java, at)

    /** The phone's success pulse and double beep, as two pulses on the wrist. Once for each run. */
    fun reached(context: Context, stopwatch: Stopwatch) {
      if (stopwatch == told) return
      told = stopwatch
      buzz(context, longArrayOf(0, 150, 100, 150))
    }
  }
}

private fun buzz(context: Context, pattern: LongArray) {
  val effect = VibrationEffect.createWaveform(pattern, -1)
  val vibrator = context.getSystemService(Vibrator::class.java)
  // As an alarm, so it still buzzes where touch feedback is turned down or off.
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
  } else {
    @Suppress("DEPRECATION")
    vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
  }
}

/** Each receiver has one alarm of its own, which a new time replaces and null or a time gone by clears. */
private fun setAlarm(context: Context, receiver: Class<out BroadcastReceiver>, at: Long?) {
  val intent = PendingIntent.getBroadcast(
    context,
    0,
    Intent(context, receiver),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
  val alarms = context.getSystemService(AlarmManager::class.java)
  if (at == null || at <= System.currentTimeMillis()) {
    alarms.cancel(intent)
  } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
    alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
  } else {
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
  }
}
