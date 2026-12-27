import CryptoKit
import Foundation
import UIKit
import WatchConnectivity
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals", category: "watch-link")

/**
 * The iPhone's end of WatchConnectivity, started at launch so a context or a sync that wakes the app
 * finds a delegate. Each side's application context is its whole state (see `Envelope.swift`): the
 * phone's carries the plan, its running workout and what it has taken in; the watch's, its workouts.
 *
 * Calls from JS and the session's callbacks all run on one serial queue, in the order they came.
 * Calls that need an active session wait for it: before activation, sending is a programmer error and
 * the watch's context reads as empty.
 */
final class WatchLinkSession: NSObject, WCSessionDelegate, @unchecked Sendable {
  static let shared = WatchLinkSession()

  private let queue = DispatchQueue(label: "com.nivedin.dailygoals.watch-link")
  /** Nil where there's no watch to pair, as on iPad. */
  private var session: WCSession?
  /** Between asking to activate and hearing back. */
  private var activating = false
  private var waiting: [() -> Void] = []
  /** Keys the system hasn't taken yet: kept until `updateApplicationContext` does. */
  private var unsent: [String: Any] = [:]
  /** The context the system last took, kept so a relaunched app sends the plan along with a workout. */
  private var sent: [String: Any] = WatchLinkSession.readSent()
  /**
   * Set when the user switches watches. The system keeps a context per watch, so the new one has none
   * of ours: the whole last context goes to it once the session is active again.
   */
  private var switched = false
  /** `[id: hash]` of the watch's workouts taken in, sent back so it can let them go. */
  private var received = UserDefaults.standard.dictionary(forKey: WatchLinkSession.receivedKey) as? [String: String] ?? [:]
  /**
   * The hash of each workout last handed to JS. Forgetting one acknowledges what JS took in, not
   * what the watch has sent since, which is handed over again.
   */
  private var handedOut: [String: String] = [:]
  /**
   * The module of the JS running now. Weak, and only ever replaced: on a reload the new module is
   * created before the old one goes, so the old one mustn't clear it.
   */
  private weak var module: WatchLinkModule?

  private static let receivedKey = "watchLink.received"

  /**
   * Keeps the app running after the watch asks to sync, so JS can start, take in and send. Without
   * it, an app the system launched in the background for the message is suspended about 2 s after
   * replying, long before JS sends anything. Main thread only.
   */
  private var syncTask: UIBackgroundTaskIdentifier = .invalid
  /** Bumped by each context sent and each task's end, so only the newest timer ends the task. */
  private var syncSends = 0

  /** From `didFinishLaunching`. */
  func start() {
    queue.sync {
      guard session == nil, WCSession.isSupported() else { return }
      let session = WCSession.default
      self.session = session
      session.delegate = self
      activating = true
      session.activate()
    }
  }

  func attach(_ module: WatchLinkModule) {
    queue.async { self.module = module }
  }

  /** Paired, and the watch app is on it: only then is there anyone to send the plan to. */
  var ready: Bool {
    queue.sync { isReady }
  }

  func publish(_ key: String, _ json: String) {
    queue.async {
      let raw = Data(json.utf8)
      do {
        let packed = try deflate(raw)
        #if DEBUG
        log.debug("\(key, privacy: .public): \(raw.count) bytes, \(packed.count) deflated")
        #endif
        self.unsent[key] = packed
        self.send()
      } catch {
        log.error("Could not deflate the \(key, privacy: .public): \(error, privacy: .public)")
      }
    }
  }

  /** The watch's workouts JS hasn't taken in, as JSON. */
  func pendingWorkouts(_ done: @escaping @Sendable ([String]) -> Void) {
    queue.async {
      self.whenActive {
        guard let session = self.session, session.activationState == .activated else { return done([]) }
        let listed = listedWorkouts(session.receivedApplicationContext)
        self.keep(stillListed(self.received, by: listed))
        let pending = unreceived(listed, received: self.received, hash: sha256)
        for (id, json) in pending { self.handedOut[id] = sha256(json) }
        log.info("The watch lists \(listed.count) workouts, \(pending.count) not taken in")
        done(pending.keys.sorted().compactMap { String(data: pending[$0]!, encoding: .utf8) })
      }
    }
  }

  func forgetWorkout(_ id: String) {
    queue.async {
      guard let hash = self.handedOut.removeValue(forKey: id) else { return }
      log.info("Took in \(id, privacy: .public)")
      var received = self.received
      received[id] = hash
      self.keep(received)
    }
  }

  /**
   * Asks the watch for its live heart rate for the next `HEART_LEASE`, if its app is running to
   * hear it. Unlike a context, a message isn't kept for later: one the watch misses is simply asked
   * again, every `HEART_ASK`, while the phone shows the workout.
   */
  func listenHeart() {
    queue.async {
      guard let session = self.session, session.activationState == .activated, session.isReachable else { return }
      session.sendMessage([ContextKey.heart: true], replyHandler: nil) { error in
        log.debug("The watch didn't hear the heart-rate ask: \(error.localizedDescription, privacy: .public)")
      }
    }
  }

  // MARK: - On the queue

  private var isReady: Bool {
    guard let session, session.activationState == .activated else { return false }
    return session.isPaired && session.isWatchAppInstalled
  }

  /** Runs once the session has activated, or failed to; at once if it isn't activating. */
  private func whenActive(_ work: @escaping () -> Void) {
    if activating {
      waiting.append(work)
    } else {
      work()
    }
  }

  private func keep(_ received: [String: String]) {
    guard received != self.received else { return }
    self.received = received
    UserDefaults.standard.set(received, forKey: Self.receivedKey)
    unsent[ContextKey.received] = received
    send()
  }

  /** Merges what's unsent into the last context. Fails while there's no watch to send to, and waits. */
  private func send() {
    guard !unsent.isEmpty, let session, session.activationState == .activated else { return }
    var context = sent
    context.merge(unsent) { $1 }
    context[ContextKey.received] = received
    context[ContextKey.at] = Int64(Date().timeIntervalSince1970 * 1000)
    do {
      try session.updateApplicationContext(context)
      sent = context
      unsent = [:]
      writeSent()
      releaseAfterSending()
    } catch {
      // Not paired, or the watch app isn't installed: it goes when the watch's state changes.
      log.info("The watch's context waits: \(error.localizedDescription, privacy: .public)")
    }
  }

  // MARK: - Staying awake for a sync, on the main thread

  /** Up to `limit` seconds, or until a context has gone and nothing more followed it for a moment. */
  private func stayAwakeForSync(limit: TimeInterval = 25) {
    DispatchQueue.main.async {
      guard self.syncTask == .invalid else { return }
      self.syncTask = UIApplication.shared.beginBackgroundTask(withName: "watch-sync") { self.endSyncTask() }
      log.info("Staying awake for the watch's sync")
      let sends = self.syncSends
      // Unless sends have started their own grace periods, or this task is long gone.
      DispatchQueue.main.asyncAfter(deadline: .now() + limit) { if sends == self.syncSends { self.endSyncTask() } }
    }
  }

  /** JS takes in, then sends the plan: the task ends 2 s after the last context, not the first. */
  private func releaseAfterSending() {
    DispatchQueue.main.async {
      guard self.syncTask != .invalid else { return }
      self.syncSends += 1
      let sends = self.syncSends
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
        if sends == self.syncSends { self.endSyncTask() }
      }
    }
  }

  private func endSyncTask() {
    guard syncTask != .invalid else { return }
    syncSends += 1
    UIApplication.shared.endBackgroundTask(syncTask)
    syncTask = .invalid
  }

  private func emitState() {
    emit("onWatchState", ["ready": isReady])
  }

  private func emit(_ event: String, _ body: [String: Any] = [:]) {
    module?.sendEvent(event, body)
  }

  // MARK: - The last context sent, on disk

  private static var sentURL: URL {
    URL.applicationSupportDirectory.appending(path: "watch-link-context.plist")
  }

  private static func readSent() -> [String: Any] {
    guard let data = try? Data(contentsOf: sentURL),
      let context = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
    else { return [:] }
    return context
  }

  private func writeSent() {
    do {
      let data = try PropertyListSerialization.data(fromPropertyList: sent, format: .binary, options: 0)
      try FileManager.default.createDirectory(at: URL.applicationSupportDirectory, withIntermediateDirectories: true)
      try data.write(to: Self.sentURL, options: .atomic)
    } catch {
      log.error("Could not keep the watch's context: \(error, privacy: .public)")
    }
  }

  // MARK: - WCSessionDelegate, called on a queue of the system's

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    queue.async {
      self.activating = false
      if let error {
        log.error("WatchConnectivity didn't activate: \(error, privacy: .public)")
      }
      if self.switched, state == .activated {
        self.switched = false
        self.unsent.merge(self.sent) { newer, _ in newer }
      }
      let waiting = self.waiting
      self.waiting = []
      waiting.forEach { $0() }
      self.send()
      self.emitState()
    }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {
    log.info("Switching watches")
  }

  /** The user switched watches. Activating again connects to the new one. */
  func sessionDidDeactivate(_ session: WCSession) {
    queue.async {
      self.switched = true
      self.activating = true
      session.activate()
    }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    queue.async {
      self.send()
      self.emitState()
    }
  }

  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    queue.async {
      log.info("A context from the watch")
      self.emit("onWatchWorkout")
    }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    // At once: the watch is waiting on it to know the phone is there.
    replyHandler(["ok": true])
    take(message)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    take(message)
  }

  private func take(_ message: [String: Any]) {
    if let json = message[ContextKey.heartLive] as? String {
      // One watch pairs with an iPhone at a time, so it's always the same one.
      queue.async { self.emit("onWatchHeart", ["json": json, "node": "watch"]) }
      return
    }
    guard message[ContextKey.sync] != nil else { return }
    stayAwakeForSync()
    queue.async { self.emit("onWatchSync") }
  }
}

private func sha256(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}
