package expo.modules.notificationanswers

import android.content.Context
import android.content.Intent
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.service.NotificationsService

/**
 * expo-notifications' own receiver, but a notification goes once one of its buttons is pressed, as on iOS. Android
 * leaves it up, and the app can't take it down when it isn't running, as after a No at night.
 */
class AnswersReceiver : NotificationsService() {
  override fun onReceiveNotificationResponse(context: Context, intent: Intent) {
    super.onReceiveNotificationResponse(context, intent)
    val answer = getNotificationResponseFromBroadcastIntent(intent)
    // A tap on the notification itself takes it down already.
    if (answer.actionIdentifier == NotificationResponse.DEFAULT_ACTION_IDENTIFIER) return
    getPresentationDelegate(context).dismissNotifications(listOf(answer.notification.notificationRequest.identifier))
  }
}
