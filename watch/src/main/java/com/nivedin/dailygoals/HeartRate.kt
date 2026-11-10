package com.nivedin.dailygoals

import android.Manifest
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.delay

private const val QUIET = 10_000L

val heartRatePermission =
  if (Build.VERSION.SDK_INT >= 36) "android.permission.health.READ_HEART_RATE" else Manifest.permission.BODY_SENSORS

/** `on` with a sensor the app may read. `beats` per minute is null until it reports, and once it goes quiet. */
data class HeartRate(val on: Boolean, val beats: Int?)

/** The heart rate, for showing only, while its caller is on a screen that's `lit`: fully on, not the always-on display. */
@Composable
fun rememberHeartRate(lit: Boolean): HeartRate {
  val context = LocalContext.current
  var on by remember { mutableStateOf(false) }
  var beats by remember { mutableStateOf<Int?>(null) }
  var heardAt by remember { mutableLongStateOf(0L) }

  // On resume, which is also where the answer to being asked for the permission arrives.
  LifecycleResumeEffect(context, lit) {
    val sensors = context.getSystemService(SensorManager::class.java)
    val sensor = sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE)
    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val value = event.values.firstOrNull()?.toInt() ?: 0
        if (value <= 0) return
        beats = value
        heardAt = event.timestamp
      }

      override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
    }
    on = sensor != null && context.checkSelfPermission(heartRatePermission) == PackageManager.PERMISSION_GRANTED
    if (on && lit) sensors.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
    onPauseOrDispose {
      sensors.unregisterListener(listener)
      beats = null
    }
  }

  // A number the sensor has stopped vouching for, as off the wrist, isn't live any more.
  LaunchedEffect(heardAt) {
    delay(QUIET)
    beats = null
  }

  return HeartRate(on, beats)
}
