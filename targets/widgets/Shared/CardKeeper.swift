import ActivityKit
import Foundation
import os
import UserNotifications
import WidgetKit

/**
 * Keeps the workout on the Lock Screen: what the app last said of it, what's been tapped since, and the notification for
 * the end of a rest. A tap changes the card here at once, and waits for the app to write it down.
 */
actor CardKeeper {
  static let shared = CardKeeper()

  /** Told of each tap, while the app's JavaScript is there to hear it. */
  private var heard: (@Sendable () -> Void)?
  private var read = false
  private var memory: CardMemory?

  private static let file = "workout-card.json"
  private static let log = Logger(subsystem: Group.id, category: "card")
  /** iOS ends an activity after eight hours. */
  private static let longest: Millis = 8 * 3_600_000

  private var now: Millis { Millis(Date().timeIntervalSince1970 * 1000) }

  /** Read once from the file, as a tap can be what started the app. */
  private func recall() -> CardMemory? {
    if !read {
      memory = Group.read(CardMemory.self, from: Self.file)
      read = true
    }
    return memory
  }

  private func keep(_ next: CardMemory?) {
    // The Today widget says the set that's up too.
    let moved = memory?.plan != next?.plan || memory?.state.at != next?.state.at
    memory = next
    read = true
    Group.write(next, to: Self.file)
    if moved { WidgetCenter.shared.reloadTimelines(ofKind: "UpNext") }
  }

  /** What it last knew, for a widget to draw from. */
  static func last() -> CardMemory? { Group.read(CardMemory.self, from: file) }

  func listen(_ heard: (@Sendable () -> Void)?) { self.heard = heard }

  /** The taps still to be written down, oldest first. */
  func taps() -> [CardTap] { recall()?.taps ?? [] }

  /** What the app says of the workout now, with the taps it has written down: null once there's none under way. */
  func show(_ plan: CardPlan?, written: [String], seen: Bool) async {
    guard let plan, !plan.sets.isEmpty else {
      keep(nil)
      arrange(nil)
      for activity in Activity<WorkoutCard>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
      return
    }
    var next = recall() ?? CardMemory(plan: plan, state: plan.opening(at: now))
    guard next.take(plan, written: written, seen: seen, at: now) else {
      keep(next)
      return
    }
    keep(next)
    await present()
  }

  func tap(_ kind: CardTap.Kind, set: String) async {
    guard var next = recall(), next.tap(kind, set: set, at: now, id: UUID().uuidString) else { return }
    keep(next)
    heard?()
    await present()
  }

  /** Puts what's known on the Lock Screen, and sets the notification for its time. */
  private func present() async {
    guard let memory else { return }
    let (plan, state) = (memory.plan, memory.state)
    if !plan.over(state, at: now) { arrange(plan.alert(in: state, at: now)) }

    let shown = WorkoutCard.ContentState(plan, state)
    // Once its rest is over iOS draws the card again without the app: it turns into the set.
    let stale = state.phase == .rest ? Date(millis: state.to) : nil
    let content = ActivityContent(state: shown, staleDate: stale, relevanceScore: 100)

    let up = Activity<WorkoutCard>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    for other in up where other.attributes.workout != plan.workout { await other.end(nil, dismissalPolicy: .immediate) }
    if let mine = up.first(where: { $0.attributes.workout == plan.workout }) {
      if mine.content.state != shown || mine.content.staleDate != stale { await mine.update(content) }
      return
    }
    // Shown before and gone: it was swiped away, unless iOS ended it for having been up so long.
    if let askedAt = memory.askedAt, now - askedAt < Self.longest { return }
    // Refused with the app in the background or Live Activities off. It's asked again as the app next comes to the front.
    do {
      _ = try Activity.request(attributes: WorkoutCard(workout: plan.workout), content: content)
    } catch {
      Self.log.notice("Not shown: \(error.localizedDescription, privacy: .public)")
      return
    }
    if var next = self.memory, next.plan.workout == plan.workout {
      next.askedAt = now
      keep(next)
    }
  }

  /** The one notification there's to be, in place of any before it. */
  private func arrange(_ alert: CardAlert?) {
    let center = UNUserNotificationCenter.current()
    let over = CardAlert.all.filter { $0 != alert?.id }
    center.removePendingNotificationRequests(withIdentifiers: over)
    center.removeDeliveredNotifications(withIdentifiers: CardAlert.all)
    guard let alert else { return }

    let content = UNMutableNotificationContent()
    content.title = alert.title
    content.body = alert.body
    content.sound = .default
    content.attachments = [Self.attached(alert.picture)].compactMap { $0 }
    let left = max(1, Double(alert.at - now) / 1000)
    center.add(UNNotificationRequest(
      identifier: alert.id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)))
  }

  /** iOS takes the file it's given away, so each has its own. */
  private static func attached(_ picture: Drawn) -> UNNotificationAttachment? {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).jpg")
    guard let shown = picture.closeUp?.jpegData(compressionQuality: 0.9), (try? shown.write(to: file)) != nil else { return nil }
    return try? UNNotificationAttachment(identifier: "", url: file)
  }
}

extension Date {
  init(millis: Millis) { self.init(timeIntervalSince1970: Double(millis) / 1000) }
}
