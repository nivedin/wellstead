import CryptoKit
import Foundation
import Observation
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "store")

/** What a context from the phone held, inflated. A key it lacked is nil, and leaves that part as it was. */
struct PhoneContext {
  /** The plan, as JSON. */
  var plan: Data? = nil
  /** The workout running on the phone, as JSON: `null` when none is. */
  var workout: Data? = nil
  /** `[id: hash]` of this watch's workouts the phone has taken in, each as the bytes it took in. */
  var received: [String: String]? = nil
  /** When the phone sent it, to tell one sent after a sync was asked for. */
  var at: Millis? = nil
}

/** The Sync button on Home, as on Wear: asking, then what came of it for a few seconds. */
enum SyncState {
  case idle, syncing, synced
  /** The phone is out of reach, or the message couldn't get to it. */
  case noPhone
  /** The phone's app sent nothing new in time: it can only send while it runs. */
  case appClosed
}

/** Where the watch's workouts go: WatchConnectivity in the app (`Link`), a stand-in in tests. */
@MainActor
protocol Publisher: AnyObject {
  /** `[id: json]` as the system last took it. */
  var published: [String: Data] { get }
  /** Publishes `[id: json]`, the watch's whole state. Throws, and changes nothing, when the system won't take it. */
  func publish(_ workouts: [String: Data]) throws
  /** Whether a message would reach the phone now. */
  var reachable: Bool { get }
  /** Asks the phone to send everything again. Returns once it has answered; throws if it can't be asked. */
  func askToSync() async throws
}

/**
 * What keeps the running workout measured: HealthKit's workout session in the app (`Session`), with
 * its heart rate and the rest alarms; none in tests. The twin of Wear's `Heart.follow`.
 */
@MainActor
protocol Recorder: AnyObject {
  /** The running workout, or none, after every change to it. */
  func follow(_ workout: Workout?)
  /** Whether finishing `workout` here now saves it to Apple Health. Asked once, as it finishes. */
  func willSave(_ workout: Workout) -> Bool
  /** `workout` ended here: saved to Apple Health if it says so (`healthSaved`), else let go. */
  func end(_ workout: Workout)
}

/**
 * The running workout and what can be started, the twin of the Wear app's `Store.kt`. The workout is
 * kept in a file, so it survives the app being closed, and published whole; see `src/lib/watch-sync.ts`
 * for how the two sides settle. A stopwatch running on one of its sets is part of it.
 *
 * What the watch publishes is its whole state: the running workout, and every workout that ended here
 * until the phone lets it go, by acknowledging the very bytes published (`received`) or listing it
 * as taken in. A publish the system refuses leaves everything on disk, and the next one tries again.
 */
@MainActor
@Observable
final class Store {
  private(set) var plan: Plan?
  private(set) var workout: Workout?

  /** Finished here and not yet taken in by the phone, which says when it has. */
  private(set) var finished: [Workout] = []

  /** Whether the phone's last context has been read, or a plan from before was on the watch. */
  private(set) var loaded = false

  /** Whether the phone's app has moved on to a plan this app can't read. */
  private(set) var outdated = false

  private(set) var sync = SyncState.idle

  private let files: Files
  private let phone: Publisher
  private let recorder: Recorder?
  private let publishDelay: Duration
  private let syncWait: Duration
  private let syncShown: Duration
  private let now: () -> Millis
  private let newId: () -> String

  /** Ended here, oldest first, and not to be taken up again from a phone that hasn't heard. */
  @ObservationIgnored private var ended: [String]

  /** Ended here and not yet let go by the phone, by id. */
  @ObservationIgnored private var waiting: [String: EndedWorkout]
  @ObservationIgnored private var received: [String: String] = [:]
  @ObservationIgnored private var phoneId: String?
  @ObservationIgnored private var publishing: Task<Void, Never>?
  /** The plan as last taken, so the same one, which comes with every context, isn't read again. */
  @ObservationIgnored private var planJSON: Data?

  /** True while what's here hasn't reached the system: at launch, or after a publish it refused. */
  @ObservationIgnored private var owed = true

  /** When the phone sent its last context. */
  @ObservationIgnored private var phoneAt: Millis?
  /** While a sync waits: the context it must beat, how it came out, and what's waiting to hear. */
  @ObservationIgnored private var syncSince: Millis?
  @ObservationIgnored private var syncResult: SyncState?
  @ObservationIgnored private var syncWaiter: CheckedContinuation<SyncState, Never>?
  @ObservationIgnored private var syncTimeout: Task<Void, Never>?

  init(
    files: Files,
    phone: Publisher,
    recorder: Recorder? = nil,
    publishDelay: Duration = .milliseconds(400),
    syncWait: Duration = .seconds(8),
    syncShown: Duration = .seconds(3),
    now: @escaping () -> Millis = { millis(Date()) },
    newId: @escaping () -> String = { UUID().uuidString.lowercased() }
  ) {
    self.files = files
    self.phone = phone
    self.recorder = recorder
    self.publishDelay = publishDelay
    self.syncWait = syncWait
    self.syncShown = syncShown
    self.now = now
    self.newId = newId
    let ended = files.readEnded()
    let waiting = Dictionary(files.readWaiting().map { ($0.workout.id, $0) }) { first, _ in first }
    self.ended = ended
    self.waiting = waiting
    plan = files.readPlan()
    loaded = plan != nil
    // Closed between a workout ending and its file going, it has still ended.
    let gone = Set(ended).union(waiting.keys)
    workout = files.readWorkout().flatMap { gone.contains($0.id) ? nil : $0 }
    if workout == nil { files.deleteWorkout() }
    finished = finishedHere()
    recorder?.follow(workout)
  }

  // MARK: - From the phone

  /** Takes in what the phone's context holds, and lets go of what it has taken in. */
  func receive(_ context: PhoneContext) {
    if let json = context.plan { takePlan(json) }
    var cleared = false
    if let json = context.workout { cleared = takePhoneWorkout(json) }
    if let received = context.received { self.received = received }
    let released = settleEnded()
    loaded = true
    if let at = context.at {
      // Any context but the one held at the ask, which activation reads again. Not a later one:
      // `at` is the phone's clock, which can be set back.
      if sync == .syncing, at != syncSince { answerSync(.synced) }
      phoneAt = at
    }
    // One the phone sent isn't sent back: the phone has it.
    if owed || cleared || released { publish() }
  }

  private func takePlan(_ json: Data) {
    if json == planJSON { return }
    do {
      plan = try parsePlan(String(decoding: json, as: UTF8.self))
      planJSON = json
      outdated = false
      files.writePlan(json)
    } catch is NewerVersion {
      planJSON = json
      outdated = true
    } catch {
      log.error("Could not read the plan: \(error, privacy: .public)")
    }
  }

  /** Settles the workout here with the phone's. True when that ended the one here. */
  private func takePhoneWorkout(_ json: Data) -> Bool {
    let phone: Workout?
    do {
      phone = try parseWorkout(String(decoding: json, as: UTF8.self))
    } catch {
      log.error("Could not read the phone's workout: \(error, privacy: .public)")
      return false
    }
    phoneId = phone?.id
    switch settle(workout, phone, ended: Set(ended).union(plan?.takenIn ?? [])) {
    case .keep: return false
    case .clear:
      clear()
      return true
    case .take(let next):
      set(next)
      return false
    }
  }

  /** Lets go of what the phone has taken in. True when anything went. */
  private func settleEnded() -> Bool {
    let takenIn = plan?.takenIn ?? []
    let gone = waiting.values.filter { isReleased($0.workout.id, $0.json, received: received, takenIn: takenIn, hash: sha256) }
    for each in gone {
      waiting[each.workout.id] = nil
      files.deleteWaiting(each.workout.id)
    }
    if !gone.isEmpty {
      finished = finishedHere()
      log.info("Let go of \(gone.map(\.workout.id).sorted().joined(separator: ","), privacy: .public)")
    }
    remember(stillEnded(ended, takenIn: takenIn, phoneId: phoneId))
    return !gone.isEmpty
  }

  /**
   * Asks the phone to send everything again, which it can only do while its app is running. The
   * answer is a context sent after the ask; the result shows for a few seconds, then the button is
   * itself again.
   */
  func requestSync() {
    guard sync == .idle else { return }
    sync = .syncing
    syncSince = phoneAt
    syncResult = nil
    Task {
      let result = await askPhone()
      log.info("Sync: \(String(describing: result), privacy: .public)")
      sync = result
      try? await Task.sleep(for: syncShown)
      sync = .idle
    }
  }

  /**
   * Whichever comes first: a newer context, the message failing, or the wait running out. The phone
   * has twice the wait to answer, as it may have to launch its app first, then the wait to send, as on Wear.
   */
  private func askPhone() async -> SyncState {
    guard phone.reachable else { return .noPhone }
    if let syncResult { return syncResult }
    return await withCheckedContinuation { waiter in
      syncWaiter = waiter
      waitForSync(syncWait * 2)
      Task { [weak self, phone, syncWait] in
        do {
          try await phone.askToSync()
          self?.waitForSync(syncWait)
        } catch {
          log.info("The phone didn't take the sync: \(error.localizedDescription, privacy: .public)")
          self?.answerSync(.noPhone)
        }
      }
    }
  }

  /** Gives up on the phone's context after `wait`, in place of any earlier deadline. */
  private func waitForSync(_ wait: Duration) {
    guard syncWaiter != nil else { return }
    syncTimeout?.cancel()
    syncTimeout = Task { [weak self] in
      try? await Task.sleep(for: wait)
      if !Task.isCancelled { self?.answerSync(.appClosed) }
    }
  }

  private func answerSync(_ result: SyncState) {
    guard sync == .syncing, syncResult == nil else { return }
    syncResult = result
    syncSince = nil
    syncTimeout?.cancel()
    syncTimeout = nil
    syncWaiter?.resume(returning: result)
    syncWaiter = nil
  }

  // MARK: - On the watch

  func start(_ template: Template) {
    guard workout == nil else { return }
    edit { _ in template.start(now: now(), unit: plan?.unit, newId: newId) }
  }

  func copy(_ entry: HistoryEntry) {
    guard workout == nil else { return }
    edit { _ in entry.copyWorkout(now: now(), unit: plan?.unit, newId: newId) }
  }

  /** `atOnce` for a change that matters right away; crown turns and drags can wait for the last one. */
  func edit(atOnce: Bool = true, _ change: (Workout?) -> Workout?) {
    guard let next = change(workout) else { return }
    workout = next
    recorder?.follow(next)
    publishing?.cancel()
    publishing = nil
    if atOnce { return saveAndPublish() }
    publishing = Task { [weak self, publishDelay] in
      try? await Task.sleep(for: publishDelay)
      if Task.isCancelled { return }
      self?.saveAndPublish()
    }
  }

  /** Saves and publishes an edit still waiting on its delay, as when the app leaves the screen. */
  func flush() {
    guard let publishing else { return }
    publishing.cancel()
    saveAndPublish()
  }

  func finish() {
    end { workout in
      workout.with {
        $0.endedAt = now()
        $0.restEndsAt = nil
        $0.restSeconds = nil
        // Said in the document itself, so the phone never writes it to Apple Health a second time.
        $0.healthSaved = recorder?.willSave(workout) ?? false
      }
    }
  }

  func discard() {
    end { workout in workout.with { $0.discarded = true } }
  }

  private func end(_ change: (Workout) -> Workout) {
    guard let current = workout else { return }
    let last = change(current).with {
      $0.updatedAt = now()
      $0.stopwatch = nil
    }
    let json: Data
    do {
      json = try encodeWorkout(last)
    } catch {
      // Kept running rather than lost.
      return log.error("Could not write the workout down: \(error, privacy: .public)")
    }
    let ended = EndedWorkout(workout: last, json: json)
    waiting[last.id] = ended
    // Before the workout's own file goes, so there's no moment with neither.
    files.writeWaiting(ended)
    remember(self.ended + [last.id])
    finished = finishedHere()
    recorder?.end(last)
    clear()
    publish()
  }

  // MARK: - Keeping and publishing

  private func saveAndPublish() {
    publishing = nil
    guard let workout else { return }
    save(workout)
    publish()
  }

  private func set(_ workout: Workout) {
    self.workout = workout
    recorder?.follow(workout)
    save(workout)
  }

  private func save(_ workout: Workout) {
    do {
      files.writeWorkout(try encodeWorkout(workout))
    } catch {
      log.error("Could not save the workout: \(error, privacy: .public)")
    }
  }

  private func clear() {
    publishing?.cancel()
    publishing = nil
    workout = nil
    recorder?.follow(nil)
    files.deleteWorkout()
  }

  private func remember(_ ids: [String]) {
    if ids == ended { return }
    ended = ids
    files.writeEnded(ids)
  }

  /** The running workout and every ended one not let go, ended ones as the bytes first written. */
  private func publish() {
    var workouts = waiting.mapValues(\.json)
    if let workout {
      do {
        workouts[workout.id] = try encodeWorkout(workout)
      } catch {
        log.error("Could not write the workout down: \(error, privacy: .public)")
      }
    }
    if workouts == phone.published {
      owed = false
      return
    }
    do {
      try phone.publish(workouts)
      owed = false
    } catch {
      // Everything is still on disk; the next publish sends it.
      owed = true
      log.info("The phone's copy waits: \(error.localizedDescription, privacy: .public)")
    }
  }

  private func finishedHere() -> [Workout] {
    waiting.values.map(\.workout).filter { $0.endedAt != nil && !$0.discarded }.sorted { $0.startedAt < $1.startedAt }
  }
}

/** SHA-256 in lowercase hex, as the phone hashes what it took in (`WatchLinkSession`). */
func sha256(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}
