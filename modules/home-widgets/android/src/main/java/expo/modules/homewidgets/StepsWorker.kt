package expo.modules.homewidgets

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.time.LocalDate
import java.time.Period
import java.time.temporal.ChronoUnit
import java.util.concurrent.TimeUnit

private const val WORK = "home-widget-steps"
private const val MINUTES = 30L

/** Keeps This Week's steps current with the app closed, which Health Connect allows once permitted. */
class StepsWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result {
    val context = applicationContext
    if (!WidgetStore.stepsOn(context)) return Result.success()
    if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return Result.success()

    return try {
      val client = HealthConnectClient.getOrCreate(context)
      val needed = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND,
      )
      if (!client.permissionController.getGrantedPermissions().containsAll(needed)) return Result.success()

      val today = startOfToday()
      val monday = startOfWeek(today)
      val days = readWeek(client, dayOfWeek(today))
      WidgetStore.saveSteps(context, monday.timeInMillis, days, System.currentTimeMillis())
      WeekWidget.refresh(context)
      Result.success()
    } catch (_: Exception) {
      // Health Connect can refuse reads for a while; the next run picks it up. Until one does, the
      // widget goes by when the steps it has were read.
      Result.success()
    }
  }

  /** Each day's steps from Monday to today, in one read. A day with none, or still to come, is zero. */
  private suspend fun readWeek(client: HealthConnectClient, today: Int): JSONArray {
    val monday = LocalDate.now().minusDays(today.toLong())
    val groups = client.aggregateGroupByPeriod(
      AggregateGroupByPeriodRequest(
        setOf(StepsRecord.COUNT_TOTAL),
        TimeRangeFilter.between(monday.atStartOfDay(), monday.plusDays(today + 1L).atStartOfDay()),
        Period.ofDays(1),
      ),
    )
    val days = LongArray(7)
    for (group in groups) {
      val day = ChronoUnit.DAYS.between(monday, group.startTime.toLocalDate()).toInt()
      if (day in days.indices) days[day] = group.result[StepsRecord.COUNT_TOTAL] ?: 0
    }
    return JSONArray().apply { days.forEach(::put) }
  }

  companion object {
    fun schedule(context: Context) {
      val request = PeriodicWorkRequestBuilder<StepsWorker>(MINUTES, TimeUnit.MINUTES)
        .setConstraints(Constraints.Builder().setRequiresBatteryNotLow(true).build())
        .build()
      // Update, not keep, so work scheduled by an earlier version takes on the constraint.
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    fun cancel(context: Context) {
      WorkManager.getInstance(context).cancelUniqueWork(WORK)
    }
  }
}
