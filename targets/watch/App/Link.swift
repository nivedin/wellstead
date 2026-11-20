import CryptoKit
import Foundation
import WatchConnectivity
import WatchKit
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "link")

/**
 * The watch's end of WatchConnectivity, the twin of the Data Layer half of the Wear app's `Store.kt`.
 * The phone's context is its whole state (see `Core/Envelope.swift`), kept by the system while this
 * app isn't running, so it's read after activation as well as whenever a new one arrives. A key the
 * context lacks leaves that part as it was.
 *
 * Session callbacks come on a queue of the system's, and hop to the main actor in the order they came.
 */
@MainActor
final class Link: NSObject {
  static let shared = Link()

  private(set) var plan: Plan?
  /** The workout running on the phone; nil when none is. */
  private(set) var phoneWorkout: Workout?
  /** `[id: hash]` of this watch's workouts the phone has taken in. */
  private(set) var received: [String: String] = [:]
  /** When the phone sent its context, to tell a fresh one after a sync. */
  private(set) var phoneAt: Millis?

  /** Each workout this watch last published, as the bytes it sent. */
  private var published: [String: Data] = [:]
  private var refreshTasks: [WKWatchConnectivityRefreshBackgroundTask] = []
  private var pending: NSKeyValueObservation?
  /** True from `activate()` until the system answers, so a failed activation doesn't hold a woken app forever. */
  private var activating = false

  func start() {
    guard WCSession.isSupported(), WCSession.default.delegate == nil else { return }
    if let json = try? Data(contentsOf: planURL) {
      plan = try? parsePlan(String(decoding: json, as: UTF8.self))
      log.info("Plan from disk: \(json.count) bytes, \(self.plan?.templates.count ?? 0) templates")
    }
    let session = WCSession.default
    session.delegate = self
    pending = session.observe(\.hasContentPending) { _, _ in
      DispatchQueue.main.async { MainActor.assumeIsolated { Link.shared.completeRefreshTasks() } }
    }
    activating = true
    session.activate()
  }

  /** The system woke the app to deliver; it may sleep again once everything has arrived. */
  func handle(_ task: WKWatchConnectivityRefreshBackgroundTask) {
    refreshTasks.append(task)
    completeRefreshTasks()
  }

  private func completeRefreshTasks() {
    let session = WCSession.default
    guard !refreshTasks.isEmpty, !activating else { return }
    // Once activated, wait for everything to arrive; if activation failed, nothing more will.
    if session.activationState == .activated && session.hasContentPending { return }
    refreshTasks.forEach { $0.setTaskCompletedWithSnapshot(false) }
    refreshTasks = []
  }

  /** Publishes this watch's workouts, its whole state. Throws, and changes nothing, when the system won't take it. */
  func publish(_ workouts: [Workout]) throws {
    var json: [String: Data] = [:]
    var packed: [String: Data] = [:]
    for workout in workouts {
      let bytes = try encodeWorkout(workout)
      json[workout.id] = bytes
      packed[workout.id] = try deflate(bytes)
    }
    try WCSession.default.updateApplicationContext([
      ContextKey.workouts: packed,
      ContextKey.at: Int64(Date().timeIntervalSince1970 * 1000),
    ])
    published = json
    log.info("Published \(workouts.count) workouts: \(json.values.map(\.count).reduce(0, +)) bytes, \(packed.values.map(\.count).reduce(0, +)) deflated")
  }

  private func take(_ context: [String: Any]) {
    if context.isEmpty { return log.info("No context from the phone yet") }
    if let at = (context[ContextKey.at] as? NSNumber)?.int64Value { phoneAt = at }

    if let packed = context[ContextKey.plan] as? Data {
      do {
        let json = try inflate(packed)
        let plan = try parsePlan(String(decoding: json, as: UTF8.self))
        self.plan = plan
        try json.write(to: planURL, options: .atomic)
        log.info("Plan: \(packed.count) bytes deflated, \(json.count) raw; \(plan.templates.count) templates, \(plan.history.count) in history, \(plan.takenIn.count) taken in, up next \(plan.upNext?.templateId ?? "none", privacy: .public)")
      } catch is NewerVersion {
        log.error("The plan is from a newer phone app")
      } catch {
        log.error("Could not read the plan: \(error, privacy: .public)")
      }
    }

    if let packed = context[ContextKey.workout] as? Data {
      do {
        let json = try inflate(packed)
        phoneWorkout = try parseWorkout(String(decoding: json, as: UTF8.self))
        log.info("Phone workout: \(packed.count) bytes deflated, \(json.count) raw; \(self.phoneWorkout?.id ?? "none running", privacy: .public)")
      } catch {
        log.error("Could not read the phone's workout: \(error, privacy: .public)")
      }
    }

    if let received = context[ContextKey.received] as? [String: String] {
      self.received = received
      log.info("Received: \(received.keys.sorted().joined(separator: ","), privacy: .public)")
      logReleased()
    }
  }

  private func logReleased() {
    let takenIn = plan?.takenIn ?? []
    let released = published.filter { isReleased($0.key, $0.value, received: received, takenIn: takenIn, hash: sha256) }
    if !released.isEmpty { log.info("Released: \(released.keys.sorted().joined(separator: ","), privacy: .public)") }
  }

  private var planURL: URL {
    let folder = URL.applicationSupportDirectory
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder.appending(path: "plan.json")
  }
}

extension Link: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    let context = session.receivedApplicationContext
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        self.activating = false
        if let error { log.error("WatchConnectivity didn't activate: \(error, privacy: .public)") }
        self.take(context)
        #if DEBUG
        self.publishFake()
        #endif
        self.completeRefreshTasks()
      }
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        self.take(context)
        self.completeRefreshTasks()
      }
    }
  }
}

#if DEBUG
extension Link {
  /**
   * Publishes a workout from a file, to prove the phone's half on the Simulator, which reads the Mac's
   * files: `xcrun simctl launch <watch> com.nivedin.dailygoals.watch -FakeWorkout <path> [-FakeDiscard YES]`.
   * Discarded, the phone takes it in without saving anything, and acknowledges it.
   */
  fileprivate func publishFake() {
    let defaults = UserDefaults.standard
    guard let path = defaults.string(forKey: "FakeWorkout") else { return }
    do {
      let text = try String(contentsOfFile: path, encoding: .utf8)
      guard var workout = try parseWorkout(text) else { return }
      if defaults.bool(forKey: "FakeDiscard") { workout.discarded = true }
      try publish([workout])
      log.info("Published the fake workout \(workout.id, privacy: .public), hash \(sha256(self.published[workout.id]!), privacy: .public)")
      logReleased()
    } catch {
      log.error("Could not publish the fake workout: \(error, privacy: .public)")
    }
  }
}
#endif

private func sha256(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}
