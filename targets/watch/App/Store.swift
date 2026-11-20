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
}

/** Where the watch's workouts go: WatchConnectivity in the app (`Link`), a stand-in in tests. */
@MainActor
protocol Publisher: AnyObject {
  /** `[id: json]` as the system last took it. */
  var published: [String: Data] { get }
  /** Publishes `[id: json]`, the watch's whole state. Throws, and changes nothing, when the system won't take it. */
  func publish(_ workouts: [String: Data]) throws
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

  private let files: Files
  private let phone: Publisher
  private let publishDelay: Duration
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

  init(
    files: Files,
    phone: Publisher,
    publishDelay: Duration = .milliseconds(400),
    now: @escaping () -> Millis = { millis(Date()) },
    newId: @escaping () -> String = { UUID().uuidString.lowercased() }
  ) {
    self.files = files
    self.phone = phone
    self.publishDelay = publishDelay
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
