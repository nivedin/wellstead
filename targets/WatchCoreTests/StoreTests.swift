import Foundation
import XCTest

@testable import WellsteadWatchCore

/**
 * The watch's store against real files in a folder of its own, and a stand-in for WatchConnectivity:
 * what it keeps, what it publishes, and when it lets an ended workout go.
 */
@MainActor
final class StoreTests: XCTestCase {
  private var folder: URL!
  private var files: Files!
  private var link: FakeLink!
  private var recorder: FakeRecorder!
  private var clock: Millis = 1_800_000_000_000
  private var ids = 0

  private func makeStore(delay: Duration = .milliseconds(400), syncTimes: Duration = .seconds(8)) -> Store {
    if folder == nil {
      folder = FileManager.default.temporaryDirectory.appending(path: "store-\(UUID().uuidString)")
      addTeardownBlock { [folder] in try? FileManager.default.removeItem(at: folder!) }
    }
    link = FakeLink()
    recorder = FakeRecorder()
    files = Files(folder: folder)
    return Store(
      files: files,
      phone: link,
      recorder: recorder,
      publishDelay: delay,
      syncWait: syncTimes,
      syncShown: syncTimes,
      now: { [unowned self] in clock },
      newId: { [unowned self] in
        ids += 1
        return "n\(ids)"
      }
    )
  }

  /** A new store over the same files, as when the app is opened again. */
  private func relaunch(_ store: Store, delay: Duration = .milliseconds(400)) -> Store {
    flushed(store)
    return makeStore(delay: delay)
  }

  /** Waits for the store's writes. */
  private func flushed(_ store: Store) { files.flush() }

  private func file(_ name: String) -> Data? { try? Data(contentsOf: folder.appending(path: name)) }

  private func phone(_ key: String, _ change: (inout [String: Any]) -> Void = { _ in }) throws -> Data {
    let documents = try JSONSerialization.jsonObject(with: fixture("phone.json")) as! [String: Any]
    var document = documents[key] as! [String: Any]
    change(&document)
    return try JSONSerialization.data(withJSONObject: document)
  }

  /** A store that has the phone's plan, and has settled with WatchConnectivity. */
  private func readyStore(delay: Duration = .milliseconds(400)) throws -> Store {
    let store = makeStore(delay: delay)
    store.receive(PhoneContext(plan: try phone("plan")))
    return store
  }

  private func checkFirstSet(_ store: Store) {
    store.edit { current in
      guard let workout = current else { return nil }
      return workout.complete(workout.order()[workout.nextPage()], now: clock)
    }
  }

  // MARK: - Running

  func testStartingPublishesAtOnceAndKeepsTheWorkout() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let workout = try XCTUnwrap(store.workout)

    XCTAssertEqual("n1", workout.id)
    XCTAssertEqual("kg", workout.unit)
    XCTAssertEqual([workout.id: try encodeWorkout(workout)], link.published)

    let again = relaunch(store)
    XCTAssertEqual(workout, again.workout)
  }

  func testStartingWhileOneRunsDoesNothing() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let first = store.workout
    store.start(store.plan!.templates[0])
    store.copy(store.plan!.history[0])
    XCTAssertEqual(first, store.workout)
    XCTAssertEqual(1, link.publishes.count)
  }

  func testCopyStartsTheSameWorkoutAgain() throws {
    let store = try readyStore()
    let entry = store.plan!.history[0]
    store.copy(entry)
    let workout = try XCTUnwrap(store.workout)
    XCTAssertEqual(entry.name, workout.name)
    XCTAssertEqual(entry.templateId, workout.templateId)
    XCTAssertNotEqual(entry.id, workout.id)
    XCTAssertTrue(workout.exercises.flatMap(\.sets).allSatisfy { !$0.done })
  }

  func testCrownTurnsPublishOnlyTheLastAfterTheDelay() async throws {
    let store = try readyStore(delay: .milliseconds(50))
    store.start(store.plan!.templates[0])
    XCTAssertEqual(1, link.publishes.count)

    for reps in 1...3 {
      store.edit(atOnce: false) { $0?.withSet(SetAt(exercise: 0, set: 0), now: self.clock) { $0.with { $0.reps = reps } } }
    }
    XCTAssertEqual(3, store.workout?.exercises[0].sets[0].reps)
    XCTAssertEqual(1, link.publishes.count)

    try await Task.sleep(for: .milliseconds(300))
    XCTAssertEqual(2, link.publishes.count)
    XCTAssertEqual(try encodeWorkout(store.workout!), link.published[store.workout!.id])
    XCTAssertEqual(store.workout, relaunch(store).workout)
  }

  func testLeavingTheScreenPublishesATurnStillWaiting() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    store.edit(atOnce: false) { $0?.withSet(SetAt(exercise: 0, set: 0), now: self.clock) { $0.with { $0.reps = 9 } } }
    XCTAssertEqual(1, link.publishes.count)

    store.flush()
    XCTAssertEqual(2, link.publishes.count)
    XCTAssertEqual(9, relaunch(store).workout?.exercises[0].sets[0].reps)
  }

  // MARK: - Ending, and letting go

  func testAFinishedWorkoutIsKeptAsThePublishedBytesUntilThePhoneHasThem() throws {
    var store = try readyStore()
    store.start(store.plan!.templates[0])
    checkFirstSet(store)
    clock += 60_000
    store.finish()

    XCTAssertNil(store.workout)
    let done = try XCTUnwrap(store.finished.first)
    XCTAssertEqual(clock, done.endedAt)
    XCTAssertNil(done.restEndsAt)
    let bytes = try XCTUnwrap(link.published[done.id])
    XCTAssertEqual([done.id], Array(link.published.keys))
    flushed(store)
    XCTAssertEqual(bytes, file("ended/\(done.id).json"))
    XCTAssertNil(file("workout.json"))
    XCTAssertEqual(done.id, file("ended.txt").map { String(decoding: $0, as: UTF8.self) })

    // Opened again, it publishes the very same bytes, never written anew.
    store = relaunch(store)
    XCTAssertEqual([done], store.finished)
    store.receive(PhoneContext())
    XCTAssertEqual([done.id: bytes], link.published)

    store.receive(PhoneContext(received: [done.id: sha256(bytes)]))
    XCTAssertEqual([], store.finished)
    XCTAssertEqual([:], link.published)
    flushed(store)
    XCTAssertNil(file("ended/\(done.id).json"))
    // Still ended: the phone hasn't listed it as taken in, so a stale copy of it isn't taken up.
    XCTAssertEqual(done.id, file("ended.txt").map { String(decoding: $0, as: UTF8.self) })
  }

  func testAnAcknowledgementOfOtherBytesLetsNothingGo() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    store.finish()
    let id = try XCTUnwrap(store.finished.first?.id)

    store.receive(PhoneContext(received: [id: sha256(Data("{}".utf8))]))
    XCTAssertEqual([id], store.finished.map(\.id))
    XCTAssertNotNil(link.published[id])
  }

  func testTakenInLetsGoAndIsForgotten() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    store.finish()
    let id = try XCTUnwrap(store.finished.first?.id)
    let publishes = link.publishes.count

    store.receive(PhoneContext(plan: try phone("plan") { $0["taken_in"] = [id] }))
    XCTAssertEqual([], store.finished)
    XCTAssertEqual([:], link.published)
    XCTAssertEqual(publishes + 1, link.publishes.count)
    flushed(store)
    XCTAssertEqual("", file("ended.txt").map { String(decoding: $0, as: UTF8.self) })
  }

  func testADiscardedWorkoutIsPublishedAndLetGoButNeverFinished() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let id = try XCTUnwrap(store.workout?.id)
    store.discard()

    XCTAssertNil(store.workout)
    XCTAssertEqual([], store.finished)
    let bytes = try XCTUnwrap(link.published[id])
    XCTAssertEqual(true, try parseWorkout(String(decoding: bytes, as: UTF8.self))?.discarded)

    // The phone never had it, so it's never in `taken_in`; `received` is what lets it go.
    store.receive(PhoneContext(received: [id: sha256(bytes)]))
    XCTAssertEqual([:], link.published)
  }

  func testARefusedPublishIsSentAgainAtTheNextOne() throws {
    let store = try readyStore()
    link.refuses = true
    store.start(store.plan!.templates[0])
    store.finish()
    let id = try XCTUnwrap(store.finished.first?.id)
    XCTAssertEqual([:], link.published)
    flushed(store)
    XCTAssertNotNil(file("ended/\(id).json"))

    link.refuses = false
    store.receive(PhoneContext())
    XCTAssertEqual([id], Array(link.published.keys))
  }

  func testNothingNewIsNotPublishedAgain() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let publishes = link.publishes.count
    store.receive(PhoneContext(plan: try phone("plan")))
    store.receive(PhoneContext(received: [:]))
    XCTAssertEqual(publishes, link.publishes.count)
  }

  func testWhatTheSystemAlreadyHoldsIsNotSentAgainAtLaunch() throws {
    var store = try readyStore()
    store.start(store.plan!.templates[0])
    store.finish()
    let held = link.published

    store = relaunch(store)
    link.published = held
    store.receive(PhoneContext())
    XCTAssertEqual(0, link.publishes.count)
  }

  // MARK: - The phone's workout

  func testThePhonesWorkoutIsTakenUpWithoutSendingItBack() throws {
    let store = try readyStore()
    store.receive(PhoneContext(workout: try phone("workout")))

    let workout = try XCTUnwrap(store.workout)
    XCTAssertEqual("id-3", workout.id)
    XCTAssertTrue(workout.onPhone)
    XCTAssertEqual(0, link.publishes.count)
    XCTAssertEqual(workout, relaunch(store).workout)
  }

  func testAWorkoutThePhoneEndedGoesHereAndFromWhatsPublished() throws {
    let store = try readyStore()
    store.receive(PhoneContext(workout: try phone("workout")))
    checkFirstSet(store)
    XCTAssertEqual(["id-3"], Array(link.published.keys))

    store.receive(PhoneContext(workout: Data("null".utf8)))
    XCTAssertNil(store.workout)
    XCTAssertEqual([:], link.published)
    flushed(store)
    XCTAssertNil(file("workout.json"))
  }

  func testAWorkoutEndedHereIsntTakenUpAgainFromAPhoneThatHasntHeard() throws {
    let store = try readyStore()
    let running = try phone("workout")
    store.receive(PhoneContext(workout: running))
    store.finish()

    store.receive(PhoneContext(workout: running))
    XCTAssertNil(store.workout)
    XCTAssertEqual(["id-3"], store.finished.map(\.id))
  }

  func testAContextWithoutAKeyLeavesThatPartAsItWas() throws {
    let store = try readyStore()
    store.receive(PhoneContext(workout: try phone("workout")))
    store.receive(PhoneContext(received: [:]))
    XCTAssertEqual("Push", store.plan?.templates.first?.name)
    XCTAssertEqual("id-3", store.workout?.id)
  }

  // MARK: - Opening the app

  func testAWorkoutThatEndedIsntTakenUpAgainAtLaunch() throws {
    var store = try readyStore()
    store.start(store.plan!.templates[0])
    flushed(store)
    let saved = try XCTUnwrap(file("workout.json"))
    store.finish()
    flushed(store)
    // As if closed between the workout ending and its own file going.
    try saved.write(to: folder.appending(path: "workout.json"))

    store = relaunch(store)
    XCTAssertNil(store.workout)
    flushed(store)
    XCTAssertNil(file("workout.json"))
  }

  func testFilesThatWontReadAreDeleted() throws {
    let store = try readyStore()
    flushed(store)
    for name in ["workout.json", "plan.json", "ended/broken.json"] {
      try Data("{not json".utf8).write(to: folder.appending(path: name))
    }

    let opened = relaunch(store)
    XCTAssertNil(opened.workout)
    XCTAssertNil(opened.plan)
    XCTAssertFalse(opened.loaded)
    XCTAssertEqual([], opened.finished)
    flushed(opened)
    XCTAssertNil(file("workout.json"))
    XCTAssertNil(file("plan.json"))
    XCTAssertNil(file("ended/broken.json"))
  }

  func testThePlanIsKeptForTheNextLaunch() throws {
    let store = makeStore()
    XCTAssertFalse(store.loaded)
    store.receive(PhoneContext())
    XCTAssertTrue(store.loaded)

    store.receive(PhoneContext(plan: try phone("plan")))
    let opened = relaunch(store)
    XCTAssertTrue(opened.loaded)
    XCTAssertEqual(store.plan, opened.plan)
  }

  // MARK: - The workout session

  func testTheSessionFollowsTheWorkoutAndHearsHowItEnded() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let id = try XCTUnwrap(store.workout?.id)
    XCTAssertEqual(id, recorder.following?.id)

    checkFirstSet(store)
    XCTAssertEqual(1, recorder.following?.doneCount)

    recorder.saves = true
    store.finish()
    XCTAssertNil(recorder.following)
    XCTAssertEqual([id], recorder.ended.map(\.id))
    XCTAssertTrue(recorder.ended[0].healthSaved)
    let json = try XCTUnwrap(link.published[id])
    XCTAssertEqual(true, (try JSONSerialization.jsonObject(with: json) as? [String: Any])?["health_saved"] as? Bool)
  }

  func testAWorkoutTheWatchDoesntSaveSaysNothingOfHealth() throws {
    let store = try readyStore()
    store.start(store.plan!.templates[0])
    let finished = try XCTUnwrap(store.workout?.id)
    store.finish()
    store.start(store.plan!.templates[0])
    recorder.saves = true
    let discarded = try XCTUnwrap(store.workout?.id)
    store.discard()

    XCTAssertEqual([false, false], recorder.ended.map(\.healthSaved))
    for id in [finished, discarded] {
      let json = try XCTUnwrap(link.published[id])
      XCTAssertNil((try JSONSerialization.jsonObject(with: json) as? [String: Any])?["health_saved"])
    }
  }

  func testTheSessionFollowsAWorkoutFromThePhoneAndOneAtLaunch() throws {
    let store = try readyStore()
    store.receive(PhoneContext(workout: try phone("workout")))
    let id = try XCTUnwrap(store.workout?.id)
    XCTAssertEqual(id, recorder.following?.id)
    store.receive(PhoneContext(workout: Data("null".utf8)))
    XCTAssertNil(store.workout)
    XCTAssertNil(recorder.following)
    XCTAssertTrue(recorder.ended.isEmpty)

    store.start(store.plan!.templates[0])
    let again = relaunch(store)
    XCTAssertEqual(again.workout?.id, recorder.following?.id)
  }

  func testAPlanFromANewerPhoneAppSaysSoUntilOneThatReads() throws {
    let store = try readyStore()
    let plan = store.plan
    store.receive(PhoneContext(plan: try phone("plan") { $0["v"] = 99 }))
    XCTAssertTrue(store.outdated)
    XCTAssertEqual(plan, store.plan)

    store.receive(PhoneContext(plan: try phone("plan")))
    XCTAssertFalse(store.outdated)
  }
}

// MARK: - Sync

extension StoreTests {
  /** A store that has had a context, and waits a fifth of a second for the phone's answer. */
  private func syncStore() throws -> Store {
    let store = makeStore(syncTimes: .milliseconds(200))
    store.receive(PhoneContext(plan: try phone("plan"), at: 100))
    return store
  }

  /** Waits until the sync has a result, or gives up. */
  private func settled(_ store: Store, from state: SyncState = .syncing) async {
    for _ in 0..<150 where store.sync == state { try? await Task.sleep(for: .milliseconds(10)) }
  }

  func testSyncWithNoPhoneInReachSaysSoWithoutAsking() async throws {
    let store = try syncStore()
    link.reachable = false
    store.requestSync()
    XCTAssertEqual(.syncing, store.sync)
    await settled(store)
    XCTAssertEqual(.noPhone, store.sync)
    XCTAssertEqual(0, link.syncsAsked)
  }

  func testSyncThatTheMessageCantReachSaysNoPhone() async throws {
    let store = try syncStore()
    link.syncFails = true
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.noPhone, store.sync)
  }

  func testSyncAnsweredByANewerContextIsSynced() async throws {
    let store = try syncStore()
    store.requestSync()
    // The phone's app sends again a moment after it answers.
    Task { @MainActor in
      try? await Task.sleep(for: .milliseconds(50))
      store.receive(PhoneContext(at: 101))
    }
    await settled(store)
    XCTAssertEqual(.synced, store.sync)
  }

  func testAContextThatCameWithTheAnswerCounts() async throws {
    let store = try syncStore()
    link.onSync = { store.receive(PhoneContext(at: 101)) }
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.synced, store.sync)
  }

  func testAContextFromAPhoneWhoseClockWentBackIsAnAnswer() async throws {
    let store = try syncStore()
    link.onSync = { store.receive(PhoneContext(at: 40)) }
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.synced, store.sync)
  }

  func testTheSameContextAgainIsNoAnswer() async throws {
    let store = try syncStore()
    // As at activation, the context the phone sent before the ask.
    link.onSync = { store.receive(PhoneContext(at: 100)) }
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.appClosed, store.sync)
  }

  func testAPhoneLaunchingItsAppHasLongerToAnswerThenTheWaitToSend() async throws {
    let store = try syncStore()
    // Longer than the wait to answer, as when the phone launches its app first.
    link.syncTakes = .milliseconds(300)
    link.onSync = {
      Task { @MainActor in
        try? await Task.sleep(for: .milliseconds(150))
        store.receive(PhoneContext(at: 101))
      }
    }
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.synced, store.sync)
  }

  func testAPhoneThatDoesntAnswerInTwiceTheWaitIsTakenAsItsAppClosed() async throws {
    let store = try syncStore()
    link.syncTakes = .milliseconds(700)
    link.onSync = { store.receive(PhoneContext(at: 101)) }
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.appClosed, store.sync)
  }

  func testAContextAfterTheWaitChangesNothing() async throws {
    let store = try syncStore()
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.appClosed, store.sync)
    store.receive(PhoneContext(at: 101))
    XCTAssertEqual(.appClosed, store.sync)
  }

  func testTheResultShowsForAWhileThenTheButtonIsBack() async throws {
    let store = try syncStore()
    link.reachable = false
    store.requestSync()
    await settled(store)
    XCTAssertEqual(.noPhone, store.sync)
    // Another tap while the result shows does nothing.
    store.requestSync()
    XCTAssertEqual(.noPhone, store.sync)
    await settled(store, from: .noPhone)
    XCTAssertEqual(.idle, store.sync)
  }
}

@MainActor
private final class FakeLink: Publisher {
  var published: [String: Data] = [:]
  var publishes: [[String: Data]] = []
  var refuses = false
  var reachable = true
  var syncFails = false
  /** How long the phone takes to answer. */
  var syncTakes: Duration = .zero
  var syncsAsked = 0
  /** Runs as the phone answers the sync, as a context that arrives with the answer. */
  var onSync: () -> Void = {}

  struct Refused: Error {}

  func askToSync() async throws {
    syncsAsked += 1
    try? await Task.sleep(for: syncTakes)
    if syncFails { throw Refused() }
    onSync()
  }

  func publish(_ workouts: [String: Data]) throws {
    if refuses { throw Refused() }
    published = workouts
    publishes.append(workouts)
  }
}

/** Stands in for the workout session: what it was told, and whether it says it saves. */
@MainActor
private final class FakeRecorder: Recorder {
  var following: Workout?
  var ended: [Workout] = []
  var saves = false

  func follow(_ workout: Workout?) { following = workout }
  func willSave(_ workout: Workout) -> Bool { saves && following?.id == workout.id }
  func end(_ workout: Workout) { ended.append(workout) }
}
