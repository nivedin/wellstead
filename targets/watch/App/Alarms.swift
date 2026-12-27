import Foundation
import UserNotifications
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "alarms")

/**
 * A rest's end and a stopwatch reaching its set's time, said by notification when no workout session
 * runs to keep the app awake: Apple Health not allowed, or another app's workout. With the app on
 * screen the system shows none of them, and the app buzzes itself. Notifications are asked for only
 * here, the first time one is needed. The twin of Wear's rest and stopwatch alarms.
 */
@MainActor
enum Alarms {
  private struct Alarm: Equatable {
    var id: String
    var at: Millis
    var title: String
    var body: String
  }

  private static var scheduled: [Alarm] = []

  /** Lines up what `workout` needs, in place of what was before; nothing while it's measured. */
  static func follow(_ workout: Workout?, measured: Bool) {
    let wanted = measured ? [] : alarms(workout, now: millis(Date()))
    guard wanted != scheduled else { return }
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: scheduled.map(\.id))
    scheduled = wanted
    guard !wanted.isEmpty else { return }
    Task {
      do {
        // Asked at most once: after an answer, this only reads it.
        guard try await center.requestAuthorization(options: [.alert, .sound]) else { return }
      } catch {
        return log.error("Could not ask for notifications: \(error, privacy: .public)")
      }
      // Replaced meanwhile by what came next.
      guard scheduled == wanted else { return }
      for alarm in wanted {
        let content = UNMutableNotificationContent()
        content.title = alarm.title
        content.body = alarm.body
        content.sound = .default
        let wait = max(Double(alarm.at - millis(Date())) / 1000, 1)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
        do {
          try await center.add(UNNotificationRequest(identifier: alarm.id, content: content, trigger: trigger))
        } catch {
          log.error("Could not line up \(alarm.id, privacy: .public): \(error, privacy: .public)")
        }
      }
    }
  }

  private static func alarms(_ workout: Workout?, now: Millis) -> [Alarm] {
    guard let workout else { return [] }
    var alarms: [Alarm] = []
    if let endsAt = workout.restEndsAt, endsAt > now {
      alarms.append(Alarm(id: "rest", at: endsAt, title: workout.name, body: "Rest over"))
    }
    if let reaches = workout.stopwatchReachesAt(), reaches > now, let at = workout.stopwatchAt(),
      let target = workout.stopwatchTarget()
    {
      let name = workout.exercises[at.exercise].name
      alarms.append(Alarm(id: "stopwatch", at: reaches, title: workout.name, body: "\(name) · \(formatClock(Int64(target)))"))
    }
    return alarms
  }
}
