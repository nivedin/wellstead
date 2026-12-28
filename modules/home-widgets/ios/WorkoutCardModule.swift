import ExpoModulesCore
import UIKit

/** What the app tells the workout's card on the Lock Screen, and hears of what was tapped on it. */
public class WorkoutCardModule: Module {
  private let awake = Awake()

  public func definition() -> ModuleDefinition {
    Name("WorkoutCard")
    Events("onTap")

    OnStartObserving("onTap") {
      Task { [weak self, awake] in
        await CardKeeper.shared.listen {
          awake.begin()
          self?.sendEvent("onTap")
        }
      }
    }

    OnStopObserving("onTap") {
      Task { await CardKeeper.shared.listen(nil) }
    }

    // Null when no workout's under way, which takes the card away.
    AsyncFunction("show") { (plan: String?, written: [String]) in
      let decoded = try plan.map { try JSONDecoder().decode(CardPlan.self, from: Data($0.utf8)) }
      let seen = await MainActor.run { UIApplication.shared.applicationState == .active }
      await CardKeeper.shared.show(decoded, written: written, seen: seen)
      if await CardKeeper.shared.taps().isEmpty { self.awake.end() }
    }

    AsyncFunction("taps") { () -> [String] in
      let encoder = JSONEncoder()
      return try await CardKeeper.shared.taps().map { String(decoding: try encoder.encode($0), as: UTF8.self) }
    }
  }
}

/** Holds iOS off suspending the app until a tap has been written down. */
private final class Awake: @unchecked Sendable {
  private let lock = NSLock()
  private var task = UIBackgroundTaskIdentifier.invalid

  func begin() {
    lock.withLock {
      guard task == .invalid else { return }
      task = UIApplication.shared.beginBackgroundTask(withName: "workout-card") { [weak self] in self?.end() }
    }
  }

  func end() {
    lock.withLock {
      guard task != .invalid else { return }
      UIApplication.shared.endBackgroundTask(task)
      task = .invalid
    }
  }
}
