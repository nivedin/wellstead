package com.nivedin.dailygoals

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import java.io.File

/** Stands in for the phone on an emulator that can't pair with one. Debug builds only. */
class FakePhone : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val data = Wearable.getDataClient(context)
    if (intent.hasExtra("dump")) {
      val pending = goAsync()
      data.getDataItems(Uri.parse("wear://*/watch/workout/"), DataClient.FILTER_PREFIX).addOnSuccessListener { items ->
        items.forEach { item ->
          val asset = DataMapItem.fromDataItem(item).dataMap.getAsset("json")!!
          val name = item.uri.lastPathSegment
          data.getFdForAsset(asset).addOnSuccessListener { response ->
            val text = response.inputStream.use { it.readBytes().decodeToString() }
            File(context.filesDir, "dump-$name.json").writeText(text)
          }
        }
        items.release()
        pending.finish()
      }
      return
    }
    val json = Base64.decode(intent.getStringExtra("json"), Base64.DEFAULT)
    val request = PutDataMapRequest.create(intent.getStringExtra("path")!!).apply {
      dataMap.putAsset("json", Asset.createFromBytes(json))
      dataMap.putLong("at", System.currentTimeMillis())
    }
    data.putDataItem(request.asPutDataRequest().setUrgent())
  }
}
