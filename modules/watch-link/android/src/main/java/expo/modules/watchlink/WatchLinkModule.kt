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
    Events(CHANGED, SYNC)

    OnStartObserving(CHANGED) { data.addListener(this@WatchLinkModule) }
    OnStopObserving(CHANGED) { data.removeListener(this@WatchLinkModule) }
    OnStartObserving(SYNC) { messages.addListener(this@WatchLinkModule) }
    OnStopObserving(SYNC) { messages.removeListener(this@WatchLinkModule) }

    Function("publishPlan") { json: String -> publish(PLAN, json) }

    // Null when no workout is running, which tells the watch one has ended.
    Function("publishWorkout") { json: String? -> publish(WORKOUT, json ?: "null") }

    AsyncFunction("pendingWorkouts") Coroutine { ->
      val items = try {
        Tasks.await(data.getDataItems(Uri.parse("wear://*$FROM_WATCH"), DataClient.FILTER_PREFIX))
      } catch (_: Exception) {
        return@Coroutine emptyList<String>()
      }
      try {
        // One at a time, so a workout that can't be read doesn't keep the others from the app.
        items.mapNotNull { item ->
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

    Function("forgetWorkout") { id: String ->
      data.deleteDataItems(Uri.parse("wear://*$FROM_WATCH$id"))
      Unit
    }
  }

  override fun onDataChanged(events: DataEventBuffer) {
    val changed = events.any {
      it.type == DataEvent.TYPE_CHANGED && it.dataItem.uri.path?.startsWith(FROM_WATCH) == true
    }
    if (changed) sendEvent(CHANGED)
  }

  override fun onMessageReceived(event: MessageEvent) {
    if (event.path == SYNC_PATH) sendEvent(SYNC)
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
