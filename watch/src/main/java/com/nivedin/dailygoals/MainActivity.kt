package com.nivedin.dailygoals

import android.Manifest
import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val wanted = listOfNotNull(
      heartRatePermission,
      Manifest.permission.POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU },
    ).filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
    if (wanted.isNotEmpty()) requestPermissions(wanted.toTypedArray(), 0)
    setContent { App() }
  }

  /**
   * Rest's end buzzes on time only with the system's Alarms & reminders switch on, and from Wear OS 5
   * it starts off. Its page opens the once, as notifications are first allowed.
   *
   * The Activity Result API that replaces this wants a newer Fragment library than the wearable
   * libraries bring, and nothing else here needs one.
   */
  @Suppress("OVERRIDE_DEPRECATION", "DEPRECATION")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    // Notifications are only asked for from Android 13, so this is never an older watch.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val notifications = permissions.indexOf(Manifest.permission.POST_NOTIFICATIONS)
    if (grantResults.getOrNull(notifications) != PackageManager.PERMISSION_GRANTED) return
    if (getSystemService(AlarmManager::class.java).canScheduleExactAlarms()) return
    try {
      startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
    } catch (e: ActivityNotFoundException) {
      // A watch with no such page: the alarm is set as closely as the system allows.
    }
  }

  override fun onResume() {
    super.onResume()
    Store.refresh()
    // The one time measuring the heart may start: a workout begun on the phone starts it when the app opens.
    Heart.resumed = true
    Heart.start()
  }

  override fun onPause() {
    Heart.resumed = false
    super.onPause()
  }
}
