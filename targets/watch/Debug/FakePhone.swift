#if DEBUG
import Foundation
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "fake")

/**
 * Stands in for the phone on a Simulator, and plays a workout ahead of the screens. Launch arguments name
 * files on the Mac, which the Simulator reads, and play once the session is active, or after 3 s
 * on a watch Simulator paired with no phone, which never activates:
 *
 *     xcrun simctl launch --terminate-running-process <watch> com.nivedin.dailygoals.watch \
 *       -FakePlan <plan.json> -FakePhoneWorkout <workout.json, or a file holding null> \
 *       -FakeReceived <{"id": "sha256"}.json> -FakeWorkout <workout.json> -FakeStart <template index> \
 *       -FakeSets <how many to check> -FakeEnd finish|discard -FakeHeart YES
 *
 * `-FakeHeart` measures the workout without HealthKit, with a reading every 5 s that climbs and falls,
 * or these over and over, `-FakeHeart 118,117,115`, so the heart is behind its pages as it would be.
 * The phone's go first, as one context, then the watch's, in that order. Each is optional. What the
 * store keeps is in the app's container (`simctl get_app_container <watch> com.nivedin.dailygoals.watch data`),
 * under `Library/Application Support`. Debug builds only.
 */
@MainActor
enum FakePhone {
  private static var played = false

  static func play(_ store: Store) {
    guard !played else { return }
    played = true
    let defaults = UserDefaults.standard
    if let heart = defaults.string(forKey: "FakeHeart") { Session.shared.fakeHeart(heart.split(separator: ",").compactMap { Int($0) }) }
    let file = { (key: String) -> Data? in
      guard let path = defaults.string(forKey: key) else { return nil }
      do {
        return try Data(contentsOf: URL(fileURLWithPath: path))
      } catch {
        log.error("Could not read \(path, privacy: .public): \(error, privacy: .public)")
        return nil
      }
    }

    let received = file("FakeReceived").flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] }
    let context = PhoneContext(plan: file("FakePlan"), workout: file("FakePhoneWorkout"), received: received)
    if context.plan != nil || context.workout != nil || context.received != nil {
      log.info("A fake context from the phone")
      store.receive(context)
    }

    if let json = file("FakeWorkout"), let workout = try? parseWorkout(String(decoding: json, as: UTF8.self)) {
      log.info("Running \(workout.id, privacy: .public) here")
      store.edit { _ in workout }
    }
    if let index = defaults.string(forKey: "FakeStart").flatMap(Int.init), let templates = store.plan?.templates,
      templates.indices.contains(index)
    {
      store.start(templates[index])
      log.info("Started \(templates[index].name, privacy: .public) as \(store.workout?.id ?? "nothing", privacy: .public)")
    }
    for _ in 0..<max(defaults.integer(forKey: "FakeSets"), 0) {
      store.edit { current in
        guard let workout = current else { return nil }
        let order = workout.order()
        let page = workout.nextPage()
        return order.indices.contains(page) ? workout.complete(order[page], now: millis(Date())) : nil
      }
    }
    switch defaults.string(forKey: "FakeEnd") {
    case "finish": store.finish()
    case "discard": store.discard()
    default: break
    }
  }
}
#endif

/**
 * Where the screens open, for screenshots on a Simulator. Launch arguments, each optional:
 * - `-FakePage 1` opens a workout on its second page, and `-FakeBottom YES` scrolled to its end;
 * - `-FakeAsk finish|discard` opens that page asking;
 * - `-FakeEdit YES` opens the set's page over a rest;
 * - `-FakeHistory <index>` opens that History entry on Home;
 * - `-FakeDim YES` draws everything as on the always-on display.
 *
 * Debug builds only; a release build always opens as a person would see it.
 */
enum FakeScreen {
  #if DEBUG
  static let page = UserDefaults.standard.integer(forKey: "FakePage")
  static let bottom = UserDefaults.standard.bool(forKey: "FakeBottom")
  static let asking = UserDefaults.standard.string(forKey: "FakeAsk")
  static let editing = UserDefaults.standard.bool(forKey: "FakeEdit")
  static let history = UserDefaults.standard.string(forKey: "FakeHistory").flatMap(Int.init)
  static let dim = UserDefaults.standard.bool(forKey: "FakeDim")
  #else
  static let page = 0
  static let bottom = false
  static let asking: String? = nil
  static let editing = false
  static let history: Int? = nil
  static let dim = false
  #endif
}
