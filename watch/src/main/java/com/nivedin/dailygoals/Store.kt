package com.nivedin.dailygoals

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.util.UUID

private const val PLAN = "/phone/plan"
private const val PHONE_WORKOUT = "/phone/workout"
private const val MY_WORKOUT = "/watch/workout/"
private const val JSON = "json"
private const val PUBLISH_DELAY = 400L
private const val SYNC = "/watch/sync"
private const val SYNC_WAIT = 8_000L
private const val SYNC_SHOWN = 3_000L

enum class SyncState { IDLE, SYNCING, SYNCED, NO_PHONE, APP_CLOSED }

/**
 * The running workout and what can be started. The workout is kept in a file, so it survives the
 * app being closed, and published whole; see `src/lib/watch-sync.ts` for how the two sides settle.
 */
object Store {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val _plan = MutableStateFlow<Plan?>(null)
  private val _workout = MutableStateFlow<Workout?>(null)
  private val _finished = MutableStateFlow<List<Workout>>(emptyList())
  private val _loaded = MutableStateFlow(false)
  private lateinit var context: Context
  private lateinit var data: DataClient
  private lateinit var file: File
  private lateinit var endedFile: File
  private var publishing: Job? = null
  private val _sync = MutableStateFlow(SyncState.IDLE)
  private var planDigest: String? = null
  private var followed: Pair<String?, Long?>? = null
  private var syncAnswer: CompletableDeferred<Unit>? = null

  val plan: StateFlow<Plan?> = _plan
  val workout: StateFlow<Workout?> = _workout

  /** Finished here and still published. Each goes once the phone says it has taken it in. */
  val finished: StateFlow<List<Workout>> = _finished

  /** Whether what's on the watch has been read: the first read can take a few seconds. */
  val loaded: StateFlow<Boolean> = _loaded

  val sync: StateFlow<SyncState> = _sync

  fun init(app: Context) {
    context = app
    data = Wearable.getDataClient(app)
    file = File(app.filesDir, "workout.json")
    endedFile = File(app.filesDir, "ended.txt")
    if (file.exists()) _workout.value = parseWorkout(file.readText())
    data.addListener { events ->
      if (events.any { it.dataItem.uri.path == PLAN || it.dataItem.uri.path == PHONE_WORKOUT }) {
        syncAnswer?.complete(Unit)
      }
      // The watch's own publish comes back here too, with nothing new in it.
      if (events.any { it.type == DataEvent.TYPE_DELETED || it.dataItem.uri.path?.startsWith(MY_WORKOUT) != true }) {
        refresh()
      }
    }
    refresh()
    following(_workout.value)
  }

  /** Reads what the phone last sent, which is on the watch even with the phone out of reach. */
  fun refresh() {
    scope.launch {
      runCatching {
        read(PLAN)?.takeIf { it.digest != planDigest }?.let {
          _plan.value = parsePlan(text(it))
          planDigest = it.digest
        }
        read(PHONE_WORKOUT)?.let { fromPhone(parseWorkout(text(it))) }
        val takenIn = _plan.value?.takenIn.orEmpty()
        val mine = readMine()
        mine.filter { (_, workout) -> workout.id in takenIn }.forEach { (uri, _) -> data.deleteDataItems(uri) }
        _finished.value = mine.map { it.second }.filter { it.endedAt != null && !it.discarded }
      }
      _loaded.value = true
    }
  }

  /** Asks the phone to send everything again, which it can only do while its app is running. */
  fun requestSync() {
    if (_sync.value == SyncState.SYNCING) return
    _sync.value = SyncState.SYNCING
    val answer = CompletableDeferred<Unit>()
    syncAnswer = answer
    scope.launch {
      val nodes = runCatching { Wearable.getNodeClient(context).connectedNodes.await() }.getOrDefault(emptyList())
      val messages = Wearable.getMessageClient(context)
      val asked = runCatching { nodes.forEach { messages.sendMessage(it.id, SYNC, null).await() } }.isSuccess
      _sync.value = when {
        nodes.isEmpty() || !asked -> SyncState.NO_PHONE
        withTimeoutOrNull(SYNC_WAIT) { answer.await() } == null -> SyncState.APP_CLOSED
        else -> SyncState.SYNCED
      }
      syncAnswer = null
      delay(SYNC_SHOWN)
      _sync.value = SyncState.IDLE
    }
  }

  private suspend fun read(path: String): Asset? {
    val items = data.getDataItems(Uri.parse("wear://*$path")).await()
    val asset = items.firstOrNull()?.let { DataMapItem.fromDataItem(it).dataMap.getAsset(JSON) }
    items.release()
    return asset
  }

  private suspend fun readMine(): List<Pair<Uri, Workout>> {
    val items = data.getDataItems(Uri.parse("wear://*$MY_WORKOUT"), DataClient.FILTER_PREFIX).await()
    val assets = items.mapNotNull { item -> DataMapItem.fromDataItem(item).dataMap.getAsset(JSON)?.let { item.uri to it } }
    items.release()
    return assets.mapNotNull { (uri, asset) -> parseWorkout(text(asset))?.let { uri to it } }
  }

  private suspend fun text(asset: Asset) =
    data.getFdForAsset(asset).await().inputStream.use { it.readBytes().decodeToString() }

  private fun fromPhone(phone: Workout?) {
    val mine = _workout.value
    when {
      phone == null -> if (mine?.onPhone == true) clear()
      mine?.id == phone.id -> mine.merge(phone).let { if (it != mine) set(it) }
      // Finished here a moment ago, and the phone hasn't heard yet.
      mine == null && phone.id != lastEnded() -> set(phone.copy(onPhone = true))
    }
  }

  fun start(template: Template) {
    if (_workout.value != null) return
    edit { template.start(System.currentTimeMillis()) { UUID.randomUUID().toString() } }
  }

  fun copy(entry: HistoryEntry) {
    if (_workout.value != null) return
    edit { entry.copyWorkout(System.currentTimeMillis()) { UUID.randomUUID().toString() } }
  }

  /** `at once` for a change that matters right away; bezel turns can wait for the last one. */
  fun edit(atOnce: Boolean = true, change: (Workout?) -> Workout?) {
    val next = change(_workout.value) ?: return
    _workout.value = next
    following(next)
    publishing?.cancel()
    publishing = scope.launch {
      if (!atOnce) delay(PUBLISH_DELAY)
      _workout.value?.let {
        save(it)
        publish(it)
      }
    }
  }

  fun finish() = end { it.copy(endedAt = System.currentTimeMillis(), restEndsAt = null, restSeconds = null) }

  fun discard() = end { it.copy(discarded = true) }

  private fun end(change: (Workout) -> Workout) {
    val last = change(_workout.value ?: return).copy(updatedAt = System.currentTimeMillis())
    publishing?.cancel()
    publish(last)
    endedFile.writeText(last.id)
    if (last.endedAt != null) _finished.value += last
    clear()
  }

  private fun lastEnded() = if (endedFile.exists()) endedFile.readText() else null

  private fun set(workout: Workout) {
    _workout.value = workout
    save(workout)
    following(workout)
  }

  private fun save(workout: Workout) = file.writeText(workout.toJson())

  private fun clear() {
    _workout.value = null
    file.delete()
    following(null)
  }

  private fun following(workout: Workout?) {
    val next = workout?.name to workout?.restEndsAt
    if (next == followed) return
    followed = next
    RestAlarm.set(context, workout?.restEndsAt)
    if (workout == null) WorkoutNotice.hide(context) else WorkoutNotice.show(context, workout)
  }

  private fun publish(workout: Workout) {
    val request = PutDataMapRequest.create(MY_WORKOUT + workout.id).apply {
      dataMap.putAsset(JSON, Asset.createFromBytes(workout.toJson().toByteArray()))
    }
    data.putDataItem(request.asPutDataRequest().setUrgent())
  }
}
