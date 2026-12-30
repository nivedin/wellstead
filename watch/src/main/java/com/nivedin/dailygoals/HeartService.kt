package com.nivedin.dailygoals

import android.annotation.SuppressLint
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

// How long the sensor may hold readings back, so the watch sleeps between batches: while the screen's
// on or the phone shows them, and while nobody looks.
private const val SOON_US = 5_000_000
private const val LATER_US = 30_000_000

/**
 * Keeps the heart-rate sensor listening through the workout, screen on or off, as a `health`
 * foreground service under the workout's own notice. A watch whose sensor can wake it is measured
 * throughout; one without is measured only while the screen is on, and the gaps stay gaps.
 */
class HeartService : Service() {
  private lateinit var sensors: SensorManager
  private lateinit var power: PowerManager
  private var sensor: Sensor? = null
  private val handler = Handler(Looper.getMainLooper())

  // The sensor goes by whichever listener waits least. Two, as one can't change how long it waits
  // without stopping the sensor, which then takes seconds to find the pulse again.
  private val patient = Readings()
  private val eager = Readings()
  private var hurried = false
  private var newest = 0L

  private val screen = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = pace()
  }

  override fun onBind(intent: Intent?) = null

  // Before Android 14, which has no `health` type, ServiceCompat leaves it out.
  @SuppressLint("InlinedApi")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Always, even when it's no longer wanted: a service started this way that doesn't is an error.
    val notice = Heart.notice?.let { WorkoutNotice.build(this, it) }
    val shown = notice != null && runCatching {
      ServiceCompat.startForeground(this, WorkoutNotice.ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    }.isSuccess
    val workout = Heart.measuring
    if (!shown || workout == null) {
      // Not started, so opening the app tries again; or stopped while starting, when the notice is
      // left to a workout that carries on.
      if (workout != null) Heart.stop(detach = true)
      end(detach = Store.workout.value != null)
      return START_NOT_STICKY
    }
    if (Heart.service !== this) {
      Heart.service = this
      listen()
    }
    // A forgotten workout stops being measured, and carries on.
    handler.removeCallbacksAndMessages(null)
    handler.postDelayed({ Heart.stop(detach = true) }, (workout.startedAt + HEART_LONGEST - System.currentTimeMillis()).coerceAtLeast(0))
    // Not restarted by the system: it couldn't be from the background. Opening the app starts it again.
    return START_NOT_STICKY
  }

  private fun listen() {
    sensors = getSystemService(SensorManager::class.java)
    power = getSystemService(PowerManager::class.java)
    val wakes = sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE, true)
    sensor = wakes ?: sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE)
    // One that can't wake the watch is only listened to while the screen is on.
    if (wakes != null) sensors.registerListener(patient, wakes, SensorManager.SENSOR_DELAY_NORMAL, LATER_US)
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_SCREEN_OFF)
    }
    ContextCompat.registerReceiver(this, screen, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    pace()
  }

  /** Hurries the sensor while the watch or the phone shows its readings, starting with those it's holding. */
  fun pace() {
    val sensor = sensor ?: return
    val hurry = power.isInteractive || sensor.isWakeUpSensor && Heart.askedFor(System.currentTimeMillis())
    if (hurry == hurried) return
    hurried = hurry
    if (hurry) {
      sensors.registerListener(eager, sensor, SensorManager.SENSOR_DELAY_NORMAL, SOON_US)
      sensors.flush(patient)
    } else {
      sensors.unregisterListener(eager)
    }
  }

  private inner class Readings : SensorEventListener {
    override fun onSensorChanged(event: SensorEvent) {
      // Both hear every reading.
      if (event.timestamp <= newest) return
      newest = event.timestamp
      read(event)
      // The phone says when it starts to look, and nothing says when it stops.
      pace()
    }

    override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
  }

  private fun read(event: SensorEvent) {
    val bpm = event.values.firstOrNull()?.toInt() ?: return
    // Off the wrist, or a reading the sensor itself doesn't trust.
    if (bpm <= 0 || event.accuracy == SensorManager.SENSOR_STATUS_NO_CONTACT ||
      event.accuracy == SensorManager.SENSOR_STATUS_UNRELIABLE
    ) {
      return
    }
    // The event's time counts from boot; a batch arrives late, so each is placed where it was taken.
    val at = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - event.timestamp) / 1_000_000
    Heart.take(Beat(at, bpm))
  }

  /** Stops. `detach` leaves the notice up, for a workout that carries on without heart rate. */
  fun end(detach: Boolean) {
    ServiceCompat.stopForeground(this, if (detach) ServiceCompat.STOP_FOREGROUND_DETACH else ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    if (::sensors.isInitialized) {
      sensors.unregisterListener(patient)
      sensors.unregisterListener(eager)
      unregisterReceiver(screen)
    }
    if (Heart.service === this) Heart.service = null
    super.onDestroy()
  }
}
