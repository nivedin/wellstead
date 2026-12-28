import Foundation
import UserNotifications

/** The app's reminders of the day's protein and water tell of what there was when it set them, and it may stay shut. */
enum Reminders {
  /** Takes back those that something just logged on a widget makes needless, and what the others say of an old amount. */
  static func logged(_ kind: HomeTap.Kind) async {
    guard let home = HomeKeeper.read() else { return }
    let center = UNUserNotificationCenter.current()
    for request in await center.pendingNotificationRequests() where request.identifier.hasPrefix("\(kind.rawValue)-") {
      // When it comes: iOS only says how long there was to go as it was set.
      guard let due = (request.content.userInfo["at"] as? NSNumber)?.int64Value else { continue }
      switch home.reminder(kind, at: due) {
      case .asSet: continue
      case .off: center.removePendingNotificationRequests(withIdentifiers: [request.identifier])
      case .outdated:
        let left = Double(due) / 1000 - Date().timeIntervalSince1970
        guard left > 0, let content = request.content.mutableCopy() as? UNMutableNotificationContent else { continue }
        content.attachments = []
        // The app goes by this to leave alone those that are still as it set them.
        content.userInfo["mark"] = nil
        if kind == .water { content.body = "\(home.amount(kind, at: due).formatted()) / \(home.data.water.goal.formatted()) \(home.data.water.unit)" }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: request.identifier, content: content, trigger: trigger))
      }
    }
  }
}
