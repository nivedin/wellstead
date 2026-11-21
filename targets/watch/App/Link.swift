import Foundation
import WatchConnectivity
import WatchKit
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "link")

/**
 * The watch's end of WatchConnectivity, the twin of the Data Layer half of the Wear app's `Store.kt`.
 * The phone's context is its whole state (see `Core/Envelope.swift`), kept by the system while this
 * app isn't running, so it's read after activation as well as whenever a new one arrives, and handed
 * to the store inflated. A key the context lacks leaves that part as it was.
 *
 * Session callbacks come on a queue of the system's, and hop to the main actor in the order they came.
 */
@MainActor
final class Link: NSObject, Publisher {
  static let shared = Link()

  /** Each workout this watch last published, as the bytes it sent. */
  private(set) var published: [String: Data] = [:]

  private var onContext: (PhoneContext) -> Void = { _ in }
  /** The phone shows the workout and wants its live heart rate (`ContextKey.heart`). */
  var onHeartAsk: () -> Void = {}
  private var refreshTasks: [WKWatchConnectivityRefreshBackgroundTask] = []
  private var pending: NSKeyValueObservation?
  /** True from `activate()` until the system answers, so a failed activation doesn't hold a woken app forever. */
  private var activating = false

  /** Starts the session. `onContext` has the phone's last context once it's active, even an empty one, then each new one. */
  func start(onContext: @escaping (PhoneContext) -> Void) {
    guard WCSession.isSupported(), WCSession.default.delegate == nil else { return }
    self.onContext = onContext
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

  /** Publishes `[id: json]`, this watch's whole state. Throws, and changes nothing, when the system won't take it. */
  func publish(_ workouts: [String: Data]) throws {
    let session = WCSession.default
    // Before activation it's a programmer error; the store publishes again once it's active.
    guard session.activationState == .activated else { throw NotActive() }
    let packed = try workouts.mapValues(deflate)
    try session.updateApplicationContext([
      ContextKey.workouts: packed,
      ContextKey.at: millis(Date()),
    ])
    published = workouts
    log.info("Published \(workouts.keys.sorted().joined(separator: ","), privacy: .public): \(workouts.values.map(\.count).reduce(0, +)) bytes, \(packed.values.map(\.count).reduce(0, +)) deflated")
  }

  /** On the watch, true while the phone is in range and this app is frontmost (or in a workout session). */
  var reachable: Bool {
    let session = WCSession.default
    return session.activationState == .activated && session.isReachable
  }

  /**
   * Sends `sync`, which wakes the phone's app if it must. The phone answers at once, then sends its
   * context again, which is what tells the store its app is running.
   */
  func askToSync() async throws {
    let session = WCSession.default
    guard session.activationState == .activated else { throw NotActive() }
    log.info("Asking the phone to sync")
    try await withCheckedThrowingContinuation { (answer: CheckedContinuation<Void, Error>) in
      session.sendMessage(
        [ContextKey.sync: true],
        replyHandler: { _ in answer.resume() },
        errorHandler: { answer.resume(throwing: $0) }
      )
    }
    log.info("The phone took the sync")
  }

  /**
   * The live heart rate, while the phone's app can hear it. One the phone misses isn't kept: the
   * next reading sends the line again.
   */
  func sendHeart(_ json: String) {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else { return }
    session.sendMessage([ContextKey.heartLive: json], replyHandler: nil) { error in
      log.debug("The phone didn't hear the heart rate: \(error.localizedDescription, privacy: .public)")
    }
  }

  private func take(_ context: [String: Any]) {
    let news = PhoneContext(
      plan: unpack(context[ContextKey.plan], "plan"),
      workout: unpack(context[ContextKey.workout], "workout"),
      received: context[ContextKey.received] as? [String: String],
      at: (context[ContextKey.at] as? NSNumber)?.int64Value
    )
    if context.isEmpty { log.info("No context from the phone yet") }
    if let at = news.at { log.debug("The phone's context of \(at)") }
    if let received = news.received { log.info("Received: \(received.keys.sorted().joined(separator: ","), privacy: .public)") }
    onContext(news)
  }

  private func unpack(_ value: Any?, _ name: String) -> Data? {
    guard let packed = value as? Data else { return nil }
    do {
      let json = try inflate(packed)
      log.info("The phone's \(name, privacy: .public): \(packed.count) bytes deflated, \(json.count) raw")
      return json
    } catch {
      log.error("Could not inflate the phone's \(name, privacy: .public): \(error, privacy: .public)")
      return nil
    }
  }
}

/** Publishing before the session is active. */
struct NotActive: Error {}

extension Link: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    let context = session.receivedApplicationContext
    // What the system holds from the last launch, so the same isn't sent again.
    let sent = listedWorkouts(session.applicationContext)
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        self.activating = false
        if let error { log.error("WatchConnectivity didn't activate: \(error, privacy: .public)") }
        if state == .activated { self.published = sent }
        self.take(context)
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

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    guard message[ContextKey.heart] != nil else { return }
    DispatchQueue.main.async { MainActor.assumeIsolated { self.onHeartAsk() } }
  }
}
