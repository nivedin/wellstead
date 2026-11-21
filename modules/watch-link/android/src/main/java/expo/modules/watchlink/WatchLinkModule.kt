package expo.modules.watchlink

import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val PLAN = "/phone/plan"
private const val WORKOUT = "/phone/workout"
private const val FROM_WATCH = "/watch/workout/"
private const val JSON = "json"
private const val CHANGED = "onWatchWorkout"
private const val SYNC_PATH = "/watch/sync"
private const val SYNC = "onWatchSync"
private const val LISTEN = "/phone/heart"
private const val LIVE_HEART = "/watch/heart/live"
private const val HEART_FROM_WATCH = "/watch/heart/"
private const val HEART = "onWatchHeart"

/**
 * The phone's end of the Data Layer. Items wait on both devices until the other is in reach. On a
 * phone with no watch set up the calls fail, which is fine, so nothing here reports that.
 */
class WatchLinkModule : Module(), DataClient.OnDataChangedListener, MessageClient.OnMessageReceivedListener {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val data get() = Wearable.getDataClient(context)
  private val messages get() = Wearable.getMessageClient(context)

  override fun definition() = ModuleDefinition {
    Name("WatchLink")
    Events(CHANGED, SYNC, HEART)

    OnStartObserving(CHANGED) { data.addListener(this@WatchLinkModule) }
    OnStopObserving(CHANGED) { data.removeListener(this@WatchLinkModule) }
    // Two events share the message listener: it stays while either is observed, so one going
    // quiet doesn't silence the other.
    OnStartObserving(SYNC) { observeMessages(SYNC, true) }
    OnStopObserving(SYNC) { observeMessages(SYNC, false) }
    OnStartObserving(HEART) { observeMessages(HEART, true) }
    OnStopObserving(HEART) { observeMessages(HEART, false) }

    Function("publishPlan") { json: String -> publish(PLAN, json) }

    // Null when no workout is running, which tells the watch one has ended.
    Function("publishWorkout") { json: String? -> publish(WORKOUT, json ?: "null") }

    AsyncFunction("pendingWorkouts") Coroutine { -> pending(FROM_WATCH) }

    Function("forgetWorkout") { id: String ->
      data.deleteDataItems(Uri.parse("wear://*$FROM_WATCH$id"))
      Unit
    }

    // Asks each watch in Bluetooth reach for its live heart rate, for the next 45 s. Never over
    // Google's cloud: a watch that far away has nothing live to show.
    Function("listenHeart") {
      Wearable.getNodeClient(context).connectedNodes.addOnSuccessListener { nodes ->
        for (node in nodes) if (node.isNearby) messages.sendMessage(node.id, LISTEN, ByteArray(0))
      }
      Unit
    }

    AsyncFunction("pendingHearts") Coroutine { -> pending(HEART_FROM_WATCH) }

    Function("forgetHeart") { id: String ->
      data.deleteDataItems(Uri.parse("wear://*$HEART_FROM_WATCH$id"))
      Unit
    }
  }

  private val observed = mutableSetOf<String>()

  @Synchronized
  private fun observeMessages(event: String, on: Boolean) {
    val before = observed.isNotEmpty()
    if (on) observed.add(event) else observed.remove(event)
    if (!before && observed.isNotEmpty()) messages.addListener(this)
    if (before && observed.isEmpty()) messages.removeListener(this)
  }

  /** Every document the watch has left under `prefix`, as text. */
  private fun pending(prefix: String): List<String> {
    val items = try {
      Tasks.await(data.getDataItems(Uri.parse("wear://*$prefix"), DataClient.FILTER_PREFIX))
    } catch (_: Exception) {
      return emptyList()
    }
    try {
      // One at a time, so one that can't be read doesn't keep the others from the app.
      return items.mapNotNull { item ->
        try {
          read(DataMapItem.fromDataItem(item).dataMap.getAsset(JSON))
        } catch (_: Exception) {
          null
        }
      }
    } finally {
      items.release()
    }
  }

  override fun onDataChanged(events: DataEventBuffer) {
    val changed = events.any {
      val path = it.dataItem.uri.path ?: ""
      it.type == DataEvent.TYPE_CHANGED && (path.startsWith(FROM_WATCH) || path.startsWith(HEART_FROM_WATCH))
    }
    if (changed) sendEvent(CHANGED)
  }

  override fun onMessageReceived(event: MessageEvent) {
    when (event.path) {
      SYNC_PATH -> sendEvent(SYNC)
      LIVE_HEART -> sendEvent(HEART, mapOf("json" to event.data.decodeToString(), "node" to event.sourceNodeId))
    }
  }

  private fun publish(path: String, json: String) {
    val request = PutDataMapRequest.create(path).apply {
      dataMap.putAsset(JSON, Asset.createFromBytes(json.toByteArray()))
      // Sending the same thing again still has to reach the watch, which is waiting on a sync.
      dataMap.putLong("at", System.currentTimeMillis())
    }
    data.putDataItem(request.asPutDataRequest().setUrgent())
  }

  private fun read(asset: Asset?): String? {
    if (asset == null) return null
    val stream = Tasks.await(data.getFdForAsset(asset)).inputStream
    return stream.use { it.readBytes().decodeToString() }
  }
}
