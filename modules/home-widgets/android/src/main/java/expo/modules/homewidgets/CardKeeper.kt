package expo.modules.homewidgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import java.util.UUID

/**
 * Keeps the workout on the lock screen: what the app last said of it, what's been tapped since, and what the phone says
 * at the end of a rest. A tap changes the card here at once, and waits for the app to write it down.
 */
internal object CardKeeper {
  private const val MEMORY = "memory"

  /** The notification that's the card, and the one that says a time is up without it. */
  private const val CARD = 1
  private const val ALERT = 2

  /** Told of each tap, while the app's JavaScript is there to hear it. */
  @Volatile var heard: (() -> Unit)? = null

  /** Whether the app is in front, where it says itself what an alert would. */
  @Volatile var front: () -> Boolean = { false }

  private fun preferences(context: Context) = context.getSharedPreferences("workout-card", Context.MODE_PRIVATE)

  fun last(context: Context): CardMemory? =
    runCatching { preferences(context).getString(MEMORY, null)?.let(CardMemory::from) }.getOrNull()

  /** What the app says of the workout now, with the taps it has written down: null once there's none under way. */
  @Synchronized
  fun show(context: Context, plan: CardPlan?, written: List<String>) {
    val now = System.currentTimeMillis()
    val last = last(context)
    if (plan == null && last == null) return
    val next = plan?.let { (last ?: CardMemory(it, it.opening(now))).take(it, written, front(), now) }
    keep(context, last, next)
    present(context, next, now)
  }

  @Synchronized
  fun tap(context: Context, kind: CardTap.Kind, set: String) {
    val now = System.currentTimeMillis()
    val last = last(context)
    val next = last?.tap(kind, set, now, UUID.randomUUID().toString()) ?: return
    keep(context, last, next)
    present(context, next, now)
    heard?.invoke()
  }

  /** It was swiped away, and stays away for this workout. */
  @Synchronized
  fun dismiss(context: Context) {
    val last = last(context) ?: return
    keep(context, last, last.copy(dismissed = true))
  }

  /** The time's up. */
  @Synchronized
  fun ring(context: Context) {
    val memory = last(context) ?: return
    val now = System.currentTimeMillis()
    // It's been moved since, and has an alarm of its own.
    if (!memory.state.over(now)) return
    present(context, memory, now, if (front()) null else memory.plan.alert(memory.state, memory.state.to - 1))
  }

  private fun keep(context: Context, last: CardMemory?, next: CardMemory?) {
    preferences(context).edit().putString(MEMORY, next?.toString()).commit()
    // The Today widget says the set that's up too.
    if (last?.plan != next?.plan || last?.state?.at != next?.state?.at) Widgets.refresh(context, UpNextWidget::class.java)
  }

  /** With an `alert` the phone says it too, by the card itself, as two would say the same. */
  private fun present(context: Context, memory: CardMemory?, now: Long, alert: CardAlert? = null) {
    val manager = NotificationManagerCompat.from(context)
    if (memory == null) {
      manager.cancel(CARD)
      manager.cancel(ALERT)
      ringAt(context, null)
      return
    }
    if (!memory.state.over(now)) {
      manager.cancel(ALERT)
      // At its end the card says so, whether or not the phone does.
      ringAt(context, memory.state.to.takeIf { it > now && memory.state.phase != CardState.Phase.set })
    }
    if (!manager.areNotificationsEnabled()) return
    // Turned off in the phone's settings, one stays as it was rather than change.
    fun on(channel: String) = manager.getNotificationChannelCompat(channel)?.importance != NotificationManagerCompat.IMPORTANCE_NONE
    val card = Card(context, memory, now)
    if (!memory.dismissed && on(WORKOUT)) manager.notify(CARD, card.build(loud = alert != null && on(REST_OVER)))
    else if (alert != null) manager.notify(ALERT, card.alert(alert))
  }

  /** To the second, where the phone allows that. */
  private fun ringAt(context: Context, at: Long?) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    val ring = CardReceiver.intent(context, CardReceiver.RING)
    when {
      at == null -> alarms.cancel(ring)
      alarms.exact() -> alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
      else -> alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
    }
  }
}

/** Whether the phone allows alarms to the second. */
internal fun AlarmManager.exact() = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || canScheduleExactAlarms()

/** What's tapped on the card, its being swiped away, and the end of its time: with the app shut, it's started for these. */
class CardReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Widgets.work(this) {
    when (val action = intent.action) {
      RING -> CardKeeper.ring(context)
      DISMISS -> CardKeeper.dismiss(context)
      else -> CardKeeper.tap(context, CardTap.Kind.valueOf(action ?: return@work), intent.getStringExtra(SET) ?: return@work)
    }
  }

  internal companion object {
    const val RING = "ring"
    const val DISMISS = "dismiss"
    private const val SET = "set"

    /** `action` is one of those, or a tap's kind, with the set it's for. */
    fun intent(context: Context, action: String, set: String? = null): PendingIntent = PendingIntent.getBroadcast(
      context, 0, Intent(context, CardReceiver::class.java).setAction(action).putExtra(SET, set), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
