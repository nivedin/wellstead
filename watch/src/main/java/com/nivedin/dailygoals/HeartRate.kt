package com.nivedin.dailygoals

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext

/** Beats per minute while on screen, for showing only. Null until there's a reading. */
@Composable
fun rememberHeartRate(): Int? {
  val context = LocalContext.current
  var beats by remember { mutableStateOf<Int?>(null) }

  DisposableEffect(context) {
    val sensors = context.getSystemService(SensorManager::class.java)
    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val value = event.values.firstOrNull()?.toInt() ?: 0
        if (value > 0) beats = value
      }

      override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
    }
    sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE)?.let {
      sensors.registerListener(listener, it, SensorManager.SENSOR_DELAY_NORMAL)
    }
    onDispose { sensors.unregisterListener(listener) }
  }
  return beats
}
