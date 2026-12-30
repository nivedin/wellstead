package com.nivedin.dailygoals

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.io.File

private const val ASK = "/phone/heart"
private const val LIVE = "/watch/heart/live"
const val MY_HEART = "/watch/heart/"
private const val JSON = "json"
private const val NEWEST = "newest"

val heartRatePermission =
  if (Build.VERSION.SDK_INT >= 36) "android.permission.health.READ_HEART_RATE" else Manifest.permission.BODY_SENSORS

/**
 * The workout being measured, the readings kept for it, oldest first, and the newest reading,
 * which is shown whether or not it's kept.
 */
data class HeartState(val workoutId: String? = null, val beats: List<Beat> = emptyList(), val latest: Beat? = null)

/**
 * The heart rate through a workout. `HeartService` listens to the sensor, screen on or off; this
 * keeps one reading every `HEART_EVERY` (and every new high) in `filesDir/heart/<workout id>.txt`,
 * answers the phone's `/phone/heart` with the live line, and hands the readings over when the
 * workout leaves the watch. See `WatchHeart` in `src/lib/watch-sync.ts`.
 *
 * A `health` foreground service can only start while the app is in front, so `start` does nothing
 * unless `MainActivity` is resumed, and it calls `start` from `onResume`. The process also starts
 * for the rest and stopwatch alarms, and the Data Layer refreshes it, and none of those may start it.
 */
object Heart {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val _state = MutableStateFlow(HeartState())
  val state: StateFlow<HeartState> = _state
  private lateinit var context: Context
  private lateinit var dir: File

  /** Whether `MainActivity` is in front, the one time the service may start. */
  var resumed = false

  /** The running workout, whether or not it's measured yet. */
  private var wanted: Workout? = null

  /** The workout the service is measuring, or about to be. */
  var measuring: Workout? = null
    private set

  /** What the service's notice shows. Kept past the end, as the service may still be starting then. */
  var notice: Workout? = null
    private set

  /** The service while it runs, which it says itself. */
  var service: HeartService? = null
  private var leaseUntil = 0L
  private var phoneNode: String? = null
  private var lastSent: Long? = null

  fun init(app: Context) {
    context = app
    dir = File(app.filesDir, "heart").apply { mkdirs() }
    Wearable.getMessageClient(app).addListener { event ->
      if (event.path == ASK) asked(event.sourceNodeId, System.currentTimeMillis())
    }
  }

  /** The workout running now, or none. Measuring a different one, or none, stops. */
  fun follow(workout: Workout?) {
    wanted = workout
    if (workout == null || workout.id != measuring?.id) stop(detach = workout != null)
    if (workout != null) start()
  }

  /** Starts measuring the running workout, if it may be: the app in front, the permission, a sensor and time left. */
  fun start() {
    val workout = wanted ?: return
    if (!resumed || measuring?.id == workout.id || !workout.measuredAt(System.currentTimeMillis())) return
    if (context.checkSelfPermission(heartRatePermission) != PackageManager.PERMISSION_GRANTED) return
    if (context.getSystemService(SensorManager::class.java).getDefaultSensor(Sensor.TYPE_HEART_RATE) == null) return
    measuring = workout
    notice = workout
    scope.launch {
      // Any readings already kept, as before the app was closed: the last one's time and the highest count.
      val kept = withContext(disk) { read(workout.id) }
      if (measuring?.id != workout.id) return@launch
      _state.value = HeartState(workout.id, kept)
      // Refused, as from the background, it's tried again the next time the app opens.
      val started = runCatching { context.startForegroundService(Intent(context, HeartService::class.java)) }
      if (started.isFailure) stop(detach = true)
    }
  }

  /**
   * Stops measuring. `detach` leaves the notice up, for a workout that carries on without it. The
   * readings stay on the watch until `handOver` or `forget`.
   */
  fun stop(detach: Boolean) {
    if (measuring == null) return
    measuring = null
    service?.end(detach)
    _state.value = HeartState()
  }

  /** A reading from the sensor, `at` on the watch's clock. */
  fun take(beat: Beat) {
    val workout = measuring ?: return
    val now = System.currentTimeMillis()
    if (!workout.measuredAt(now)) return stop(detach = true)
    val state = _state.value
    if (state.workoutId != workout.id || beat.at < workout.startedAt || beat.bpm !in 1..300) return
    if (state.latest != null && beat.at <= state.latest.at) return
    if (!keepBeat(state.beats, beat)) {
      _state.value = state.copy(latest = beat)
      return
    }
    _state.value = state.copy(beats = state.beats + beat, latest = beat)
    scope.launch(disk) { runCatching { File(dir, "${workout.id}.txt").appendText("${beat.at},${beat.bpm}\n") } }
    sendLive(now)
  }

  /** The phone shows the workout, and wants its heart rate for the next `HEART_LEASE`. */
  fun asked(node: String, now: Long) {
    // A new lease sends at once, without waiting for the next reading.
    if (now >= leaseUntil) lastSent = null
    leaseUntil = now + HEART_LEASE
    phoneNode = node
    sendLive(now)
    service?.pace()
  }

  /** Whether the phone is showing the heart rate, by when it last asked for it. */
  fun askedFor(now: Long) = now < leaseUntil

  private fun sendLive(now: Long) {
    val state = _state.value
    val id = state.workoutId ?: return
    val node = phoneNode ?: return
    if (!sendsLive(state.beats, state.latest, now, leaseUntil, lastSent)) return
    lastSent = state.beats.last().at
    val json = heartJson(id, state.beats.window()).toByteArray()
    scope.launch {
      // Only to the phone that asked, and only while it's in Bluetooth's reach: further away a message
      // would go by way of Google's cloud, which live heart rate never does. Out of reach, this one is
      // skipped, and the next tries again. Looked at for each send, so a lease outlives no move away.
      val near = runCatching {
        Wearable.getNodeClient(context).connectedNodes.await().any { it.id == node && it.isNearby }
      }.getOrDefault(false)
      if (near) Wearable.getMessageClient(context).sendMessage(node, LIVE, json)
    }
  }

  /** Sends the phone a finished workout's readings, and keeps them until the Data Layer has them. */
  fun handOver(workoutId: String) {
    scope.launch {
      val beats = withContext(disk) { read(workoutId) }
      if (beats.isEmpty()) return@launch forget(workoutId)
      val request = PutDataMapRequest.create(MY_HEART + workoutId).apply {
        dataMap.putAsset(JSON, Asset.createFromBytes(heartJson(workoutId, beats).toByteArray()))
        dataMap.putLong(NEWEST, beats.last().at)
      }
      val sent = runCatching { Wearable.getDataClient(context).putDataItem(request.asPutDataRequest().setUrgent()).await() }
      if (sent.isSuccess) forget(workoutId)
    }
  }

  /** Deletes a workout's readings, as when it's discarded. */
  fun forget(workoutId: String) {
    scope.launch(disk) { File(dir, "$workoutId.txt").delete() }
  }

  /**
   * Hands over what's still waiting, but for the running workout's, and lets go of what the phone
   * never took in, `HEART_FORGOTTEN` after its newest reading.
   */
  suspend fun settle(runningId: String?) {
    val waiting = withContext(disk) { dir.listFiles { file -> file.extension == "txt" }.orEmpty().map { it.nameWithoutExtension } }
    waiting.filter { it != runningId && it != measuring?.id }.forEach(::handOver)
    val data = Wearable.getDataClient(context)
    val items = data.getDataItems(Uri.parse("wear://*$MY_HEART"), DataClient.FILTER_PREFIX).await()
    val old = items.filter {
      DataMapItem.fromDataItem(it).dataMap.getLong(NEWEST) < System.currentTimeMillis() - HEART_FORGOTTEN
    }.map { it.uri }
    items.release()
    old.forEach { data.deleteDataItems(it) }
  }

  /** The readings kept in a workout's file. A line torn as the app closed is skipped. */
  private fun read(workoutId: String): List<Beat> =
    runCatching { File(dir, "$workoutId.txt").readLines() }.getOrDefault(emptyList()).mapNotNull { line ->
      val (at, bpm) = line.split(",").takeIf { it.size == 2 } ?: return@mapNotNull null
      Beat(at.toLongOrNull() ?: return@mapNotNull null, bpm.toIntOrNull() ?: return@mapNotNull null)
    }
}

/** The newest reading and the line up to it, while there's a live one. */
data class LiveHeart(val bpm: Int, val window: List<Beat>)

/** The heart rate to show, which goes once the newest reading is `QUIET` old. */
@Composable
fun rememberLiveHeart(): LiveHeart? {
  val state by Heart.state.collectAsState()
  val latest = state.latest ?: return null
  val now = remember(latest) { mutableLongStateOf(System.currentTimeMillis()) }
  LaunchedEffect(latest) {
    delay((latest.at + QUIET - now.longValue).coerceAtLeast(0) + 1)
    now.longValue = System.currentTimeMillis()
  }
  if (liveHeart(latest, now.longValue) == null) return null
  return LiveHeart(latest.bpm, liveLine(state.beats, latest))
}
