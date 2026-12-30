import Foundation
import HealthKit
import Observation
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "session")
private let heartRate = HKQuantityType(.heartRate)
private let perMinute = HKUnit.count().unitDivided(by: .minute())

/**
 * The heart rate the screens show: whether the running workout is measured, which keeps its room on
 * the screens with or without a reading, the readings kept in the last two minutes, oldest first, and
 * the newest, kept or not. The twin of Wear's `HeartState`.
 */
@MainActor
@Observable
final class HeartState {
  fileprivate(set) var measured = false
  fileprivate(set) var beats: [Beat] = []
  fileprivate(set) var latest: Beat?
}

/**
 * The running workout's HealthKit session, the twin of Wear's `Heart` and `HeartService`. It keeps
 * the app running with the wrist down, so a rest's end buzzes on time, and measures heart rate, which
 * Apple Health keeps. A workout finished here is saved to Apple Health with it, and says so to the
 * phone (`healthSaved`), which then doesn't save it again; one discarded, or ended on the phone, is
 * let go, and the phone saves it as ever.
 *
 * It starts only with the app frontmost, where the permission sheet can show, and only for 6 hours
 * from the workout's start (`measuredAt`). Without one, as when Apple Health isn't allowed or another
 * app's workout runs, the rest and the stopwatch are told by notifications (`Alarms`).
 *
 * While the phone shows the workout it asks for the live heart rate (`ContextKey.heart`), and this
 * answers for `HEART_LEASE` with the last two minutes, at most every `HEART_EVERY`.
 */
@MainActor
final class Session: NSObject, Recorder {
  static let shared = Session()

  let heart = HeartState()
  /** Sends the phone a live `WatchHeart`, as JSON. */
  var send: (String) -> Void = { _ in }

  /** Whether the app is frontmost, the one time a session may start. */
  var frontmost = false {
    didSet { if frontmost { start() } }
  }

  private let health = HKHealthStore()
  /** The running workout, whether or not it's measured. */
  private var wanted: Workout?
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  /** The workout the session is for. */
  private var measuring: Workout?
  private var starting = false
  /** A workout whose session the system ended, as when another app started one: not tried again. */
  private var gaveUp: String?
  private var leaseUntil: Millis = 0
  private var lastSent: Millis?
  /** Debug builds' stand-in for HealthKit is measuring (`-FakeHeart`): no session starts. */
  fileprivate var faking = false

  // MARK: - Recorder

  func follow(_ workout: Workout?) {
    wanted = workout
    if let measuring, measuring.id != workout?.id { stop(saving: nil) }
    start()
    Alarms.follow(workout, measured: heart.measured)
  }

  func willSave(_ workout: Workout) -> Bool {
    measuring?.id == workout.id && builder != nil
      && health.authorizationStatus(for: .workoutType()) == .sharingAuthorized
  }

  func end(_ workout: Workout) {
    guard measuring?.id == workout.id else { return }
    stop(saving: workout.healthSaved && workout.endedAt != nil ? workout : nil)
  }

  // MARK: - Starting and stopping

  /** Starts measuring the running workout, if it may be: frontmost, Health there and allowed, and time left. */
  private func start() {
    guard let workout = wanted, frontmost, measuring == nil, !starting, !faking, gaveUp != workout.id,
      HKHealthStore.isHealthDataAvailable(), workout.measuredAt(millis(Date()))
    else { return }
    starting = true
    Task {
      defer { starting = false }
      // One left running when the app was closed is this workout's, or goes.
      if let old = await recoverable() { adopt(old) }
      guard measuring == nil, wanted?.id == workout.id else { return }
      await authorize()
      guard wanted?.id == workout.id, measuring == nil else { return }
      guard health.authorizationStatus(for: .workoutType()) == .sharingAuthorized else {
        return log.info("Workouts can't be saved to Apple Health: no session")
      }
      do {
        try await begin(workout)
      } catch {
        log.error("Could not start the session: \(error, privacy: .public)")
        detach()
      }
    }
  }

  /** Asks once, on the watch: to save workouts, and to read heart rate. HealthKit remembers that it asked. */
  private func authorize() async {
    let share: Set<HKSampleType> = [.workoutType()]
    let read: Set<HKObjectType> = [heartRate]
    do {
      if try await health.statusForAuthorizationRequest(toShare: share, read: read) == .shouldRequest {
        try await health.requestAuthorization(toShare: share, read: read)
      }
    } catch {
      log.error("Could not ask for Apple Health: \(error, privacy: .public)")
    }
  }

  private func begin(_ workout: Workout) async throws {
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = .traditionalStrengthTraining
    configuration.locationType = .indoor
    let session = try HKWorkoutSession(healthStore: health, configuration: configuration)
    let builder = session.associatedWorkoutBuilder()
    builder.dataSource = HKLiveWorkoutDataSource(healthStore: health, workoutConfiguration: configuration)
    attach(session, builder, workout)
    // From the workout's own start, which may be on the phone a while ago.
    let started = date(workout.startedAt)
    session.startActivity(with: started)
    try await builder.beginCollection(at: started)
    // The workout it's for, which a session recovered after the app was closed is matched by.
    try await builder.addMetadata([HKMetadataKeySyncIdentifier: workout.id, HKMetadataKeySyncVersion: 1])
    log.info("Measuring \(workout.id, privacy: .public)")
  }

  private func attach(_ session: HKWorkoutSession, _ builder: HKLiveWorkoutBuilder, _ workout: Workout) {
    session.delegate = self
    builder.delegate = self
    self.session = session
    self.builder = builder
    measuring = workout
    heart.measured = true
    heart.beats = []
    heart.latest = nil
    Alarms.follow(wanted, measured: true)
  }

  /** Forgets the session, which has ended or is ending. */
  private func detach() {
    session = nil
    builder = nil
    measuring = nil
    heart.measured = false
    heart.beats = []
    heart.latest = nil
    lastSent = nil
    Alarms.follow(wanted, measured: false)
  }

  /** Ends the session: saves `saving` to Apple Health, finished at its end, or lets the workout go. */
  private func stop(saving last: Workout?) {
    guard let session, let builder else { return detach() }
    detach()
    session.end()
    Task {
      do {
        if let last, let ended = last.endedAt {
          try await builder.endCollection(at: date(ended))
          try await builder.addMetadata([
            HKMetadataKeySyncIdentifier: last.id,
            HKMetadataKeySyncVersion: NSNumber(value: last.updatedAt),
          ])
          _ = try await builder.finishWorkout()
          log.info("Saved \(last.id, privacy: .public) to Apple Health")
        } else {
          builder.discardWorkout()
        }
      } catch {
        // The phone has been told it's saved, so it won't be; the log is all that says so.
        log.error("Could not save the workout to Apple Health: \(error, privacy: .public)")
        builder.discardWorkout()
      }
    }
  }

  // MARK: - After the app was closed

  /** The system relaunched the app for a session that was running: kept if it's the running workout's. */
  func recover() {
    Task {
      if let old = await recoverable() { adopt(old) }
    }
  }

  private func recoverable() async -> HKWorkoutSession? {
    await withCheckedContinuation { answer in
      health.recoverActiveWorkoutSession { session, _ in answer.resume(returning: session) }
    }
  }

  private func adopt(_ session: HKWorkoutSession) {
    let builder = session.associatedWorkoutBuilder()
    builder.dataSource = HKLiveWorkoutDataSource(healthStore: health, workoutConfiguration: session.workoutConfiguration)
    let id = builder.metadata[HKMetadataKeySyncIdentifier] as? String
    guard let wanted, wanted.id == id, measuring == nil || measuring?.id == id else {
      log.info("Letting go of a session for \(id ?? "no workout", privacy: .public)")
      session.end()
      builder.discardWorkout()
      return
    }
    if measuring == nil { attach(session, builder, wanted) }
    log.info("Recovered the session for \(wanted.id, privacy: .public)")
  }

  // MARK: - Heart rate

  private func take(_ beat: Beat, from builder: HKLiveWorkoutBuilder) {
    guard builder === self.builder, let workout = measuring else { return }
    let now = millis(Date())
    if !workout.measuredAt(now) {
      log.info("Six hours: no longer measuring \(workout.id, privacy: .public)")
      gaveUp = workout.id
      return stop(saving: nil)
    }
    if beat.at < workout.startedAt || !(1...300).contains(beat.bpm) { return }
    if let latest = heart.latest, beat.at <= latest.at { return }
    heart.latest = beat
    guard keepBeat(heart.beats, beat) else { return }
    // Only the line is shown and sent; Apple Health keeps every reading.
    heart.beats = (heart.beats + [beat]).window()
    sendLive(now)
  }

  /** The phone shows the workout, and wants its heart rate for the next `HEART_LEASE`. */
  func asked(_ now: Millis) {
    // A new lease sends at once, without waiting for the next reading.
    if now >= leaseUntil { lastSent = nil }
    leaseUntil = now + HEART_LEASE
    sendLive(now)
  }

  private func sendLive(_ now: Millis) {
    guard let workout = measuring,
      sendsLive(heart.beats, heart.latest, now: now, leaseUntil: leaseUntil, lastSent: lastSent),
      let newest = heart.beats.last
    else { return }
    lastSent = newest.at
    send(heartJson(workoutId: workout.id, beats: heart.beats.window()))
  }

  private func failed(_ session: HKWorkoutSession, _ error: Error) {
    guard session === self.session else { return }
    log.error("The session stopped: \(error, privacy: .public)")
    // As when another app's workout started: not taken back from it.
    gaveUp = measuring?.id
    builder?.discardWorkout()
    detach()
  }
}

extension Session: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  nonisolated func workoutSession(
    _ session: HKWorkoutSession, didChangeTo state: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date
  ) {
    log.debug("Session: \(from.rawValue) to \(state.rawValue)")
  }

  nonisolated func workoutSession(_ session: HKWorkoutSession, didFailWithError error: Error) {
    Task { @MainActor in self.failed(session, error) }
  }

  nonisolated func workoutBuilderDidCollectEvent(_ builder: HKLiveWorkoutBuilder) {}

  nonisolated func workoutBuilder(_ builder: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
    guard types.contains(heartRate), let statistics = builder.statistics(for: heartRate),
      let quantity = statistics.mostRecentQuantity(), let interval = statistics.mostRecentQuantityDateInterval()
    else { return }
    let beat = Beat(at: millis(interval.end), bpm: Int(quantity.doubleValue(for: perMinute).rounded()))
    Task { @MainActor in self.take(beat, from: builder) }
  }
}

#if DEBUG
extension Session {
  /**
   * Measures without HealthKit, for screenshots on a Simulator (`-FakeHeart`): two minutes back, then one
   * every 5 s. They're `readings` if there are any, over and over, else a heart that climbs and falls.
   */
  func fakeHeart(_ readings: [Int]) {
    faking = true
    let start = millis(Date()) - HEART_WINDOW
    let bpm = { (at: Millis) -> Int in
      if !readings.isEmpty { return readings[Int((at - start) / HEART_EVERY) % readings.count] }
      let t = Double(at - start) / 1000
      return Int((128 + 12 * sin(t / 19) + 4 * sin(t / 5.3)).rounded())
    }
    heart.measured = true
    heart.beats = (0...HEART_WINDOW / HEART_EVERY).map { start + $0 * HEART_EVERY }.map { Beat(at: $0, bpm: bpm($0)) }
    heart.latest = heart.beats.last
    Task {
      while true {
        try? await Task.sleep(for: .seconds(5))
        let at = millis(Date())
        let beat = Beat(at: at, bpm: bpm(at))
        heart.latest = beat
        heart.beats = (heart.beats + [beat]).window()
      }
    }
  }
}
#endif
