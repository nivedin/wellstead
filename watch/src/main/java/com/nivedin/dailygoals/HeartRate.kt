package com.nivedin.dailygoals

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleStartEffect

/** Reports beats per minute, for showing only, while its caller is on a lit screen. */
@Composable
fun ReadHeartRate(onBeats: (Int) -> Unit) {
  val context = LocalContext.current
  val report by rememberUpdatedState(onBeats)

  LifecycleStartEffect(context) {
    val sensors = context.getSystemService(SensorManager::class.java)
    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val value = event.values.firstOrNull()?.toInt() ?: 0
        if (value > 0) report(value)
      }

      override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
    }
    sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE)?.let {
      sensors.registerListener(listener, it, SensorManager.SENSOR_DELAY_NORMAL)
    }
    onStopOrDispose { sensors.unregisterListener(listener) }
  }
}
