package expo.modules.homewidgets

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.core.app.NotificationCompat
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import java.io.File
import java.text.NumberFormat
import kotlin.math.roundToInt

/**
 * expo-notifications' own receiver, with what it leaves out on Android: a reminder's picture, and that it goes once one of
 * its buttons is pressed, as on iOS. Android leaves it up, and the app can't take it down when it isn't running, as after a
 * No at night.
 */
class RemindersReceiver : NotificationsService() {
  override fun getPresentationDelegate(context: Context) = Reminders(context)

  override fun onReceiveNotificationResponse(context: Context, intent: Intent) {
    super.onReceiveNotificationResponse(context, intent)
    val answer = getNotificationResponseFromBroadcastIntent(intent)
    // A tap on the notification itself takes it down already.
    if (answer.actionIdentifier == NotificationResponse.DEFAULT_ACTION_IDENTIFIER) return
    getPresentationDelegate(context).dismissNotifications(listOf(answer.notification.notificationRequest.identifier))
  }
}

class Reminders(context: Context) : ExpoPresentationDelegate(context) {
  override fun presentNotification(notification: Notification, behavior: NotificationBehaviorRecord?) {
    if (since(notification)?.second != Reminder.off) super.presentNotification(notification, behavior)
  }

  /** What it's about, and what's become of it since the app set it: something may have been logged on a widget with the app shut. */
  private fun since(notification: Notification): Pair<HomeTap.Kind, Reminder>? {
    val kind = HomeTap.Kind.entries.find { notification.notificationRequest.identifier.startsWith("${it.name}-") } ?: return null
    return WidgetStore.read(context)?.let { kind to it.reminder(kind, System.currentTimeMillis()) }
  }

  override suspend fun createNotification(notification: Notification, notificationBehavior: NotificationBehaviorRecord?): android.app.Notification {
    val plain = super.createNotification(notification, notificationBehavior)
    val since = since(notification)
    if (since?.second == Reminder.outdated) {
      val water = WidgetStore.read(context)?.takeIf { since.first == HomeTap.Kind.water } ?: return plain
      val number = NumberFormat.getIntegerInstance()
      val words = "${number.format(water.amount(since.first, System.currentTimeMillis()))} / ${number.format(water.data.water.goal)} ${water.data.water.unit}"
      return NotificationCompat.Builder(context, plain).setContentText(words).setStyle(NotificationCompat.BigTextStyle().bigText(words)).build()
    }
    val told = notification.notificationRequest.content.body ?: return plain
    val picture = told.textOrNull("picture")?.let { BitmapFactory.decodeFile(File(context.filesDir, "pictures/$it").path) } ?: return plain
    return NotificationCompat.Builder(context, plain)
      .setLargeIcon(told.optJSONObject("small")?.let { part ->
        // A square of it, where what it's about is.
        fun at(key: String, of: Int) = (part.getDouble(key) * of).roundToInt()
        val (left, top) = at("x", picture.width) to at("y", picture.height)
        Bitmap.createBitmap(picture, left, top, at("width", picture.width).coerceAtMost(picture.width - left), at("height", picture.height).coerceAtMost(picture.height - top))
      })
      .setStyle(NotificationCompat.BigPictureStyle().bigPicture(picture).bigLargeIcon(null as Bitmap?))
      .build()
  }
}
