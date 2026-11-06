package expo.modules.homewidgets

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.util.Calendar
import java.util.concurrent.TimeUnit

private const val WORK = "home-widget-steps"
private const val MINUTES = 30L

/** Keeps This Week's steps current with the app closed, which Health Connect allows once permitted. */
class StepsWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result {
    val context = applicationContext
    if (!WidgetStore.stepsOn(context)) return Result.success()
    if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return Result.success()

    val client = HealthConnectClient.getOrCreate(context)
    val needed = setOf(
      HealthPermission.getReadPermission(StepsRecord::class),
      HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND,
    )
    if (!client.permissionController.getGrantedPermissions().containsAll(needed)) return Result.success()

    return try {
      val today = startOfToday()
      val monday = startOfWeek(today)
      val days = JSONArray()
      for (day in 0 until 7) days.put(if (day > dayOfWeek(today)) 0 else readDay(client, monday, day))
      WidgetStore.saveSteps(context, monday.timeInMillis, days)
      WeekWidget.refresh(context)
      Result.success()
    } catch (_: Exception) {
      // Health Connect can refuse reads for a while; the next run picks it up.
      Result.success()
    }
  }

  private suspend fun readDay(client: HealthConnectClient, monday: Calendar, day: Int): Long {
    val start = (monday.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, day) }
    val end = (start.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 1) }
    val result = client.aggregate(
      AggregateRequest(
        setOf(StepsRecord.COUNT_TOTAL),
        TimeRangeFilter.between(start.toInstant(), end.toInstant()),
      ),
    )
    return result[StepsRecord.COUNT_TOTAL] ?: 0
  }

  companion object {
    fun schedule(context: Context) {
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(
        WORK,
        ExistingPeriodicWorkPolicy.KEEP,
        PeriodicWorkRequestBuilder<StepsWorker>(MINUTES, TimeUnit.MINUTES).build(),
      )
    }

    fun cancel(context: Context) {
      WorkManager.getInstance(context).cancelUniqueWork(WORK)
    }
  }
}
