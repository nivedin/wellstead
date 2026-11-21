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
import java.io.FileOutputStream
import java.io.IOException
import java.util.UUID

private const val PLAN = "/phone/plan"
private const val PHONE_WORKOUT = "/phone/workout"
private const val MY_WORKOUT = "/watch/workout/"
private const val MINE = "/watch/"
private const val JSON = "json"
private const val PUBLISH_DELAY = 400L
private const val SYNC = "/watch/sync"
private const val SYNC_WAIT = 8_000L
private const val SYNC_SHOWN = 3_000L

/** Files are written off the main thread, one at a time in the order asked for: the workout's and the heart's. */
internal val disk = Dispatchers.IO.limitedParallelism(1)

enum class SyncState { IDLE, SYNCING, SYNCED, NO_PHONE, APP_CLOSED }

/**
 * The running workout and what can be started. The workout is kept in a file, so it survives the
 * app being closed, and published whole; see `src/lib/watch-sync.ts` for how the two sides settle.
 * A stopwatch running on one of its sets is part of it, and is kept the same way.
 * One that ends stays in a file of its own until the Data Layer has it.
 */
object Store {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

  private val _plan = MutableStateFlow<Plan?>(null)
  private val _workout = MutableStateFlow<Workout?>(null)
  private val _finished = MutableStateFlow<List<Workout>>(emptyList())
  private val _loaded = MutableStateFlow(false)
  private val _outdated = MutableStateFlow(false)
  private lateinit var context: Context
  private lateinit var data: DataClient
  private lateinit var file: File
  private lateinit var endedFile: File
  private lateinit var waitingFiles: File

  /** Ended here, oldest first, and not to be taken up again from a phone that hasn't heard. */
  private var ended = emptyList<String>()

  /** Ended here and not yet in the Data Layer. */
  private var waiting = emptyList<Workout>()
  private var phoneId: String? = null
  private var publishing: Job? = null
  private val _sync = MutableStateFlow(SyncState.IDLE)
  private var planDigest: String? = null
  private var followed: Pair<String?, Long?>? = null
  private var timedUntil: Long? = null
  private var syncAnswer: CompletableDeferred<Unit>? = null
  private val _alarms = MutableStateFlow(0)

  val plan: StateFlow<Plan?> = _plan
  val workout: StateFlow<Workout?> = _workout

  /** Finished here and not yet taken in by the phone, which says when it has. */
  val finished: StateFlow<List<Workout>> = _finished

  /** Whether what's on the watch has been read: the first read can take a few seconds. */
  val loaded: StateFlow<Boolean> = _loaded

  val sync: StateFlow<SyncState> = _sync

  /** How many alarms have gone off. The always-on display is still otherwise, and looks at the time again at each. */
  val alarms: StateFlow<Int> = _alarms

  fun alarmed() {
    _alarms.value++
  }

  /** Whether the phone's app has moved on to a plan this app can't read. */
  val outdated: StateFlow<Boolean> = _outdated

  fun init(app: Context) {
    context = app
    Heart.init(app)
    data = Wearable.getDataClient(app)
    file = File(app.filesDir, "workout.json")
    endedFile = File(app.filesDir, "ended.txt")
    waitingFiles = File(app.filesDir, "ended").apply { mkdirs() }
    ended = runCatching { endedFile.readLines().filter(String::isNotBlank) }.getOrDefault(emptyList())
    waiting = waitingFiles.listFiles { each -> each.extension == "json" }.orEmpty().mapNotNull(::readWorkout)
    _finished.value = waiting.filter { it.endedAt != null && !it.discarded }
    // Closed between a workout ending and its file going, it has still ended.
    val ids = ended + waiting.map { it.id }
    _workout.value = readWorkout(file)?.takeIf { it.id !in ids }
    if (_workout.value == null) file.delete()
    data.addListener { events ->
      if (events.any { it.dataItem.uri.path == PLAN || it.dataItem.uri.path == PHONE_WORKOUT }) {
        syncAnswer?.complete(Unit)
      }
      // The watch's own publishes come back here too, with nothing new in them. A workout of its own
      // going is the phone having taken it in.
      if (events.any {
          val path = it.dataItem.uri.path.orEmpty()
          !path.startsWith(MINE) || (it.type == DataEvent.TYPE_DELETED && path.startsWith(MY_WORKOUT))
        }
      ) {
        refresh()
      }
    }
    refresh()
    following(_workout.value)
  }

  /** Reads what the phone last sent, which is on the watch even with the phone out of reach. */
  fun refresh() {
    scope.launch {
      // Each on its own, so one the watch can't read doesn't hold up the others.
      runCatching { readPlan() }.onFailure { if (it is NewerVersion) _outdated.value = true }
      runCatching { readPhoneWorkout() }
      runCatching { settleEnded() }
      _loaded.value = true
      runCatching { Heart.settle(_workout.value?.id) }
    }
  }

  private suspend fun readPlan() {
    val asset = read(PLAN)?.takeIf { it.digest != planDigest } ?: return
    _plan.value = parsePlan(text(asset))
    planDigest = asset.digest
    _outdated.value = false
  }

  private suspend fun readPhoneWorkout() {
    val phone = parseWorkout(text(read(PHONE_WORKOUT) ?: return))
    phoneId = phone?.id
    when (val next = settle(_workout.value, phone, ended.toSet() + _plan.value?.takenIn.orEmpty())) {
      FromPhone.Keep -> Unit
      FromPhone.Clear -> clear()
      is FromPhone.Take -> set(next.workout)
    }
  }

  /** Sends what's still waiting, and lets go of what the phone has taken in. */
  private suspend fun settleEnded() {
    val takenIn = _plan.value?.takenIn.orEmpty()
    waiting.forEach { if (it.id in takenIn) sent(it) else handOver(it) }
    val mine = readMine()
    mine.filter { (_, workout) -> workout.id in takenIn }.forEach { (uri, _) -> data.deleteDataItems(uri) }
    _finished.value = (mine.map { it.second } + waiting).distinctBy { it.id }.filter { it.endedAt != null && !it.discarded }
    remember(stillEnded(ended, takenIn, phoneId))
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
    // One at a time, so one that can't be read doesn't hide the rest.
    return assets.mapNotNull { (uri, asset) -> runCatching { parseWorkout(text(asset)) }.getOrNull()?.let { uri to it } }
  }

  private suspend fun text(asset: Asset) =
    data.getFdForAsset(asset).await().inputStream.use { it.readBytes().decodeToString() }

  fun start(template: Template) {
    if (_workout.value != null) return
    edit { template.start(System.currentTimeMillis(), _plan.value?.unit) { UUID.randomUUID().toString() } }
  }

  fun copy(entry: HistoryEntry) {
    if (_workout.value != null) return
    edit { entry.copyWorkout(System.currentTimeMillis(), _plan.value?.unit) { UUID.randomUUID().toString() } }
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
    val last = change(_workout.value ?: return).copy(updatedAt = System.currentTimeMillis(), stopwatch = null)
    publishing?.cancel()
    waiting += last
    val text = last.toJson()
    // Before the workout's own file goes, so there's no moment with neither.
    scope.launch(disk) { runCatching { File(waitingFiles, "${last.id}.json").replaceWith(text) } }
    remember(ended + last.id)
    if (last.endedAt != null) _finished.value += last
    // A discarded workout's heart rate goes with it.
    clear(keepHeart = !last.discarded)
    handOver(last)
  }

  /** Publishes an ended workout, and keeps its file until the Data Layer has it. */
  private fun handOver(workout: Workout) = scope.launch { if (publish(workout)) sent(workout) }

  private fun sent(workout: Workout) {
    waiting = waiting.filter { it.id != workout.id }
    scope.launch(disk) { File(waitingFiles, "${workout.id}.json").delete() }
  }

  private fun remember(ids: List<String>) {
    if (ids == ended) return
    ended = ids
    scope.launch(disk) { runCatching { endedFile.replaceWith(ids.joinToString("\n")) } }
  }

  private fun set(workout: Workout) {
    _workout.value = workout
    save(workout)
    following(workout)
  }

  private fun save(workout: Workout) {
    val text = workout.toJson()
    scope.launch(disk) { runCatching { file.replaceWith(text) } }
  }

  /** The workout leaves the watch. Its heart rate goes to the phone, which drops it with a discarded workout. */
  private fun clear(keepHeart: Boolean = true) {
    val id = _workout.value?.id
    _workout.value = null
    scope.launch(disk) { file.delete() }
    following(null)
    if (id != null) if (keepHeart) Heart.handOver(id) else Heart.forget(id)
  }

  private fun following(workout: Workout?) {
    // First, so measuring has stopped before the notice it runs under goes.
    Heart.follow(workout)
    val reaches = workout?.stopwatchReachesAt()
    if (reaches != timedUntil) {
      timedUntil = reaches
      StopwatchAlarm.set(context, reaches)
    }
    val next = workout?.name to workout?.restEndsAt
    if (next == followed) return
    followed = next
    RestAlarm.set(context, workout?.restEndsAt)
    if (workout == null) WorkoutNotice.hide(context) else WorkoutNotice.show(context, workout)
  }

  /** True once the Data Layer has it, which keeps it until the phone is in reach. */
  private suspend fun publish(workout: Workout): Boolean {
    val request = PutDataMapRequest.create(MY_WORKOUT + workout.id).apply {
      dataMap.putAsset(JSON, Asset.createFromBytes(workout.toJson().toByteArray()))
    }
    return runCatching { data.putDataItem(request.asPutDataRequest().setUrgent()).await() }.isSuccess
  }
}

/** A file that won't read is no use kept, and mustn't stop the app from opening. */
private fun readWorkout(file: File): Workout? =
  runCatching { parseWorkout(file.readText()) }.getOrNull().also { if (it == null) file.delete() }

/** Whole or not at all: closed part-way through, the last full copy is still there. */
private fun File.replaceWith(text: String) {
  val next = File(parentFile, "$name.new")
  FileOutputStream(next).use {
    it.write(text.toByteArray())
    it.fd.sync()
  }
  if (!next.renameTo(this)) throw IOException("Could not replace $name")
}
