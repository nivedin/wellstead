import Foundation
import XCTest

@testable import WellsteadWatchCore

// The Wear app's `LogicTest.kt`, case for case and in the same order. A case added there is added here.

private func aSet(_ id: String, _ updatedAt: Millis = 0, done: Bool = false, reps: Int = 8) -> SetRow {
  SetRow(id: id, tag: "normal", weightKg: 60, reps: reps, seconds: nil, completedAt: done ? updatedAt : nil, updatedAt: updatedAt)
}

private func exercise(_ id: String, _ sets: [SetRow], _ superset: String? = nil, rest: Int = 90) -> ExerciseRow {
  ExerciseRow(
    id: id, exerciseId: "e-\(id)", name: "Exercise \(id)", kind: "weight_reps", supersetId: superset,
    restSeconds: rest, step: 2.5, target: nil, sets: sets
  )
}

private func workout(_ exercises: ExerciseRow..., updatedAt: Millis = 0) -> Workout {
  Workout(
    id: "w", templateId: nil, name: "Push", startedAt: 0, endedAt: nil, discarded: false,
    restEndsAt: nil, restSeconds: nil, updatedAt: updatedAt, exercises: exercises
  )
}

private func at(_ exercise: Int, _ set: Int) -> SetAt { SetAt(exercise: exercise, set: set) }

/** Days are pinned to one zone, so the tests read the same anywhere. */
let testCalendar: Calendar = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "America/New_York")!
  return calendar
}()

private let day: Millis = 24 * 60 * 60 * 1000

/** 6 Nov 2026 at noon in the test zone. */
private let noon = millis(testCalendar.date(from: DateComponents(year: 2026, month: 11, day: 6, hour: 12))!)

final class LogicTests: XCTestCase {
  func testStartGivesEveryRowItsOwnId() {
    var next = 0
    let template = Template(id: "t", name: "Push", exercises: [exercise("", [aSet(""), aSet("")])])
    let started = template.start(now: 500) { defer { next += 1 }; return "id-\(next)" }

    let ids = [started.id, started.exercises[0].id] + started.exercises[0].sets.map(\.id)
    XCTAssertEqual(ids.count, Set(ids).count)
    XCTAssertEqual("t", started.templateId)
    XCTAssertEqual(500, started.exercises[0].sets[0].updatedAt)
  }

  func testStartAndCopyGiveSupersetsIdsOfTheirOwn() {
    var next = 0
    let newId = { () -> String in defer { next += 1 }; return "id-\(next)" }
    let template = Template(id: "t", name: "Push", exercises: [
      exercise("a", [aSet("1")], "s1"), exercise("b", [aSet("2")], "s1"),
      exercise("c", [aSet("3")], "s2"), exercise("d", [aSet("4")], "s2"), exercise("e", [aSet("5")]),
    ])
    let started = template.start(now: 500, newId: newId)
    let copied = workout(exercise("a", [aSet("1", 5, done: true)], "s1"), exercise("b", [aSet("2", 5, done: true)], "s1"))
      .with { $0.endedAt = 900 }.toHistory().copyWorkout(now: 2000, newId: newId)

    let groups = started.exercises.map(\.supersetId)
    XCTAssertEqual(groups[0], groups[1])
    XCTAssertEqual(groups[2], groups[3])
    XCTAssertNotEqual(groups[0], groups[2])
    XCTAssertNil(groups[4])
    XCTAssertTrue(Set(groups.compactMap { $0 }).isDisjoint(with: ["s1", "s2"]))
    XCTAssertEqual(template.exercises.count, started.exercises.count)
    XCTAssertEqual(copied.exercises[0].supersetId, copied.exercises[1].supersetId)
    XCTAssertNotNil(copied.exercises[0].supersetId)
    XCTAssertFalse([groups[0], groups[2], "s1"].contains(copied.exercises[0].supersetId))
  }

  func testSetsRunStraightThrough() {
    let w = workout(exercise("a", [aSet("1"), aSet("2")]), exercise("b", [aSet("3")]))
    XCTAssertEqual([at(0, 0), at(0, 1), at(1, 0)], w.order())
  }

  func testASupersetTakesTurns() {
    let w = workout(
      exercise("a", [aSet("1"), aSet("2")], "s"),
      exercise("b", [aSet("3")], "s"),
      exercise("c", [aSet("4")])
    )
    XCTAssertEqual([at(0, 0), at(1, 0), at(0, 1), at(2, 0)], w.order())
  }

  func testASupersetTakesTurnsWithAnotherExerciseBetween() {
    let w = workout(
      exercise("a", [aSet("1"), aSet("2")], "s"),
      exercise("b", [aSet("3")]),
      exercise("c", [aSet("4"), aSet("5")], "s")
    )
    XCTAssertEqual([at(0, 0), at(2, 0), at(0, 1), at(2, 1), at(1, 0)], w.order())
  }

  func testNextPageSkipsDoneSets() {
    let w = workout(exercise("a", [aSet("1", 1, done: true), aSet("2")]))
    XCTAssertEqual(1, w.nextPage())
  }

  func testNextPageGoesForwardFirstThenBackToSkippedSets() {
    let w = workout(exercise("a", [aSet("1"), aSet("2", 1, done: true), aSet("3")]))
    XCTAssertEqual(2, w.nextPage(1))
    XCTAssertEqual(0, w.nextPage(2))
  }

  func testNextPageIsPastTheEndWhenAllAreDone() {
    let w = workout(exercise("a", [aSet("1", 1, done: true)]))
    XCTAssertEqual(1, w.nextPage())
    XCTAssertEqual(1, w.doneCount)
    XCTAssertEqual(1, w.setCount)
  }

  func testCompletingASetStartsItsRest() {
    let w = workout(exercise("a", [aSet("1"), aSet("2")]), updatedAt: 1).complete(at(0, 0), now: 1000)
    XCTAssertTrue(w.exercises[0].sets[0].done)
    XCTAssertEqual(91_000, w.restEndsAt)
    XCTAssertEqual(90, w.restSeconds)
    XCTAssertEqual(1000, w.updatedAt)
  }

  // The phone sends it, but the watch doesn't show it.
  func testATargetIsNeverLogged() {
    let empty = SetRow(id: "1", tag: "normal", weightKg: nil, reps: nil, seconds: nil, completedAt: nil, updatedAt: 0)
    let target = Target(weightKg: 62.5, reps: 8, seconds: nil, why: "Add 2.5 kg")
    let lift = workout(exercise("a", [empty]).with { $0.target = target })
    XCTAssertEqual(lift, lift.complete(at(0, 0), now: 1000))
  }

  func testASetWithNothingToLogStaysUnchecked() {
    let empty = SetRow(id: "1", tag: "normal", weightKg: 60, reps: nil, seconds: nil, completedAt: nil, updatedAt: 0)
    let lift = workout(exercise("a", [empty, aSet("2")]))
    XCTAssertEqual(lift, lift.complete(at(0, 0), now: 1000))
    XCTAssertFalse(lift.exercises[0].canCheck(empty))
    // A timed one needs its time, whatever else it has.
    let hold = workout(exercise("a", [aSet("1"), aSet("2")]).with { $0.kind = "duration" })
    XCTAssertEqual(hold, hold.complete(at(0, 0), now: 1000))
    let timed = hold.withSet(at(0, 0), now: 500) { $0.with { $0.seconds = 45 } }
    XCTAssertTrue(timed.complete(at(0, 0), now: 1000).exercises[0].sets[0].done)
  }

  func testTheLastSetStartsNoRestAndEndsTheOneBefore() {
    let w = workout(exercise("a", [aSet("1"), aSet("2")])).complete(at(0, 0), now: 1000)
    XCTAssertEqual(91_000, w.restEndsAt)
    let last = w.complete(at(0, 1), now: 2000)
    XCTAssertTrue(last.exercises[0].sets[1].done)
    XCTAssertNil(last.restEndsAt)
    XCTAssertNil(last.restSeconds)
    XCTAssertEqual(2000, last.updatedAt)
  }

  func testASetThatIsGoneChangesNothing() {
    let w = workout(exercise("a", [aSet("1")]))
    XCTAssertEqual(w, w.withSet(at(0, 1), now: 1000) { $0.with { $0.reps = 1 } })
    XCTAssertEqual(w, w.withSet(at(1, 0), now: 1000) { $0.with { $0.reps = 1 } })
    for gone in [at(0, 1), at(1, 0)] {
      XCTAssertEqual(w, w.complete(gone, now: 1000))
      XCTAssertEqual(w, w.uncomplete(gone, now: 1000))
      XCTAssertEqual(w, w.startStopwatch(gone, now: 1000))
    }
  }

  func testASupersetRestsOnlyAfterItsLastExercise() {
    let w = workout(exercise("a", [aSet("1")], "s"), exercise("b", [aSet("2")], "s"))
    XCTAssertNil(w.complete(at(0, 0), now: 1000).restEndsAt)
    XCTAssertEqual(91_000, w.complete(at(1, 0), now: 1000).restEndsAt)
  }

  func testUncompletingKeepsTheValuesAndCountsAsAnEdit() {
    let w = workout(exercise("a", [aSet("1", 1, done: true)])).uncomplete(at(0, 0), now: 2000)
    XCTAssertFalse(w.exercises[0].sets[0].done)
    XCTAssertEqual(8, w.exercises[0].sets[0].reps)
    XCTAssertEqual(2000, w.exercises[0].sets[0].updatedAt)
  }

  func testAdjustingRestPastZeroEndsIt() {
    let w = workout(exercise("a", [aSet("1")])).withRest(10_000, seconds: 30, now: 0)
    XCTAssertEqual(25_000, w.adjustRest(15, now: 5000).restEndsAt)
    XCTAssertEqual(45, w.adjustRest(15, now: 5000).restSeconds)
    XCTAssertNil(w.adjustRest(-15, now: 5000).restEndsAt)
  }

  func testMergeKeepsTheNewerEditOfEachSet() {
    let mine = workout(exercise("a", [aSet("1", 500, reps: 5), aSet("2", 100, reps: 5)]))
    let phone = workout(exercise("a", [aSet("1", 100, reps: 9), aSet("2", 500, reps: 9)]))
    let sets = mine.merge(phone).exercises[0].sets
    XCTAssertEqual(5, sets[0].reps)
    XCTAssertEqual(9, sets[1].reps)
  }

  func testMergeTakesThePhonesStructure() {
    let mine = workout(exercise("a", [aSet("1"), aSet("2")]))
    let phone = workout(exercise("a", [aSet("1")]), exercise("b", [aSet("3")]))
    let merged = mine.merge(phone)
    XCTAssertEqual(["a", "b"], merged.exercises.map(\.id))
    XCTAssertEqual(1, merged.exercises[0].sets.count)
    XCTAssertTrue(merged.onPhone)
  }

  func testMergeKeepsTheNewerRest() {
    let mine = workout(exercise("a", [aSet("1")])).withRest(9000, seconds: 90, now: 500)
    XCTAssertEqual(9000, mine.merge(mine.with { $0.restEndsAt = nil; $0.updatedAt = 100 }).restEndsAt)
    XCTAssertNil(mine.merge(mine.with { $0.restEndsAt = nil; $0.updatedAt = 900 }).restEndsAt)
  }

  func testMergingTwiceChangesNothing() {
    let mine = workout(exercise("a", [aSet("1", 500, reps: 5)]))
    let phone = workout(exercise("a", [aSet("1", 100, reps: 9)]))
    let once = mine.merge(phone)
    XCTAssertEqual(once, once.merge(phone))
  }

  func testWeightStepsInTheDisplayUnit() {
    XCTAssertEqual(62.5, stepWeight(60, 2.5, up: true, "kg"), accuracy: 0.001)
    XCTAssertEqual(0, stepWeight(1, 2.5, up: false, "kg"), accuracy: 0.001)
    XCTAssertEqual(2.5, stepWeight(nil, 2.5, up: true, "kg"), accuracy: 0.001)
    // Help from a machine: up is more help, and it never turns into added weight.
    XCTAssertEqual(-32.5, stepWeight(-30, 2.5, up: true, "kg"), accuracy: 0.001)
    XCTAssertEqual(-27.5, stepWeight(-30, 2.5, up: false, "kg"), accuracy: 0.001)
    XCTAssertEqual(0, stepWeight(-1, 2.5, up: false, "kg"), accuracy: 0.001)
    XCTAssertEqual(140, displayWeight(stepWeight(61.235, 5, up: true, "lb"), "lb"), accuracy: 0.05)
  }

  func testNumbersDropATrailingZero() {
    XCTAssertEqual("60", formatNumber(60))
    XCTAssertEqual("62.5", formatNumber(62.5))
  }

  func testAWorkoutFinishedHereKeepsOnlyWhatWasDone() {
    let warmup = aSet("1", 1, done: true).with { $0.tag = "warmup"; $0.weightKg = 20 }
    let w = workout(
      exercise("a", [warmup, aSet("2", 1, done: true), aSet("3")]),
      exercise("b", [aSet("4")])
    ).with { $0.endedAt = 900 }

    let entry = w.toHistory()

    XCTAssertEqual(900, entry.endedAt)
    XCTAssertEqual(480, entry.volumeKg, accuracy: 0.001)
    XCTAssertEqual(2, entry.setCount)
    XCTAssertEqual(["Exercise a"], entry.exercises.map(\.name))
  }

  func testHistoryAddsWorkoutsThePhoneHasntTakenIn() {
    let onPhone = HistoryEntry(id: "old", name: "Old", startedAt: 100, endedAt: 200, volumeKg: 0, recordCount: 0, exercises: [])
    let waiting = workout(exercise("a", [aSet("1", 1, done: true)])).with { $0.id = "new"; $0.startedAt = 500; $0.endedAt = 600 }

    XCTAssertEqual(["new", "old"], fullHistory([onPhone], takenIn: [], finished: [waiting]).map(\.id))
  }

  func testHistoryPrefersThePhonesCopy() {
    let onPhone = HistoryEntry(id: "same", name: "Push", startedAt: 100, endedAt: 200, volumeKg: 0, recordCount: 2, exercises: [])
    let waiting = workout(exercise("a", [aSet("1", 1, done: true)])).with { $0.id = "same"; $0.endedAt = 200 }

    let history = fullHistory([onPhone], takenIn: [], finished: [waiting])
    XCTAssertEqual(1, history.count)
    XCTAssertEqual(2, history.first?.recordCount)
  }

  func testHistoryDropsAWorkoutDeletedOnThePhone() {
    let deleted = workout(exercise("a", [aSet("1", 1, done: true)])).with { $0.id = "gone"; $0.endedAt = 200 }

    XCTAssertEqual([], fullHistory([], takenIn: ["gone"], finished: [deleted]))
  }

  func testAPlannedWorkoutHasNoTemplate() {
    let planned = Template(id: "", name: "Chest", exercises: [exercise("a", [aSet("1")])])

    XCTAssertNil(planned.start(now: 500) { "id" }.templateId)
  }

  func testCopyingAWorkoutStartsItAgainUnchecked() {
    let done = workout(exercise("a", [aSet("1", 5, done: true)])).with { $0.templateId = "t"; $0.endedAt = 900 }
    var next = 0

    let copy = done.toHistory().copyWorkout(now: 2000) { defer { next += 1 }; return "new-\(next)" }

    XCTAssertEqual("t", copy.templateId)
    XCTAssertEqual("Push", copy.name)
    XCTAssertEqual(2000, copy.startedAt)
    XCTAssertNil(copy.endedAt)
    XCTAssertEqual(["e-a"], copy.exercises.map(\.exerciseId))
    XCTAssertEqual(1, copy.exercises.first?.sets.count)
    let copied = copy.exercises[0].sets[0]
    XCTAssertEqual(60, copied.weightKg)
    XCTAssertEqual(8, copied.reps)
    XCTAssertFalse(copied.done)
    XCTAssertNotEqual("1", copied.id)
  }

  func testHistoryNamesTheFirstTwoExercisesWithoutEquipment() {
    let names = ["Bicep Curl (Dumbbell)", "Plank", "Bench Dip"]
    let rows = names.map {
      ExerciseRow(id: "", exerciseId: "", name: $0, kind: "weight_reps", supersetId: nil, restSeconds: 90, step: 2.5, target: nil, sets: [])
    }
    let entry = HistoryEntry(id: "a", name: "Arms", startedAt: 0, endedAt: 0, volumeKg: 0, recordCount: 0, exercises: rows)

    XCTAssertEqual("Bicep Curl, Plank", entry.firstExercises)
  }

  func testOneSetIsSingular() {
    XCTAssertEqual("1 set", setsLabel(1))
    XCTAssertEqual("4 sets", setsLabel(4))
  }

  func testDaysReadAsTodayYesterdayOrADate() {
    let locale = Locale(identifier: "en_US")
    XCTAssertEqual("Today", dayLabel(noon - 1000, now: noon, calendar: testCalendar, locale: locale))
    XCTAssertEqual("Yesterday", dayLabel(noon - day, now: noon, calendar: testCalendar, locale: locale))
    XCTAssertEqual("Mon 2 Nov", dayLabel(noon - 4 * day, now: noon, calendar: testCalendar, locale: locale))
  }

  func testDurationsRead() {
    XCTAssertEqual("52 min", formatMinutes(52 * 60_000))
    XCTAssertEqual("1 h 5 min", formatMinutes(65 * 60_000))
  }

  func testAnExerciseOpensOnItsFirstSetLeft() {
    let w = workout(
      exercise("a", [aSet("1")]),
      exercise("b", [aSet("2", 1, done: true), aSet("3")]),
      exercise("c", [aSet("4", 1, done: true)])
    )
    XCTAssertEqual(2, w.pageOf(1))
    XCTAssertEqual(3, w.pageOf(2))
  }

  func testAnExerciseWithNoSetsHasNoPage() {
    // The phone keeps an exercise whose last set was deleted.
    let w = workout(exercise("a", [aSet("1")]), exercise("b", []))

    XCTAssertNil(w.pageOf(1))
  }

  func testValuesReadLikeTheyDoOnThePhone() {
    XCTAssertEqual("70 × 5", formatValues(70, 5, nil, "kg"))
    XCTAssertEqual("62.5 × 8", formatValues(62.5, 8, nil, "kg"))
    XCTAssertEqual("−30 × 8", formatValues(-30, 8, nil, "kg"))
    XCTAssertEqual("12", formatValues(nil, 12, nil, "kg"))
    XCTAssertEqual("60s", formatValues(nil, nil, 60, "kg"))
  }

  func testAWorkoutSurvivesARoundTrip() throws {
    let past = Past(weightKg: 60, reps: 8, seconds: nil)
    let done = aSet("1", 5, done: true).with { $0.previous = past }
    let w = workout(exercise("a", [done], "s")).withRest(9000, seconds: 90, now: 700)
    XCTAssertEqual(w, try parseWorkout(text(w)))
    XCTAssertNotEqual(w.with { $0.onPhone = true }, try parseWorkout(text(w)))
  }

  func testTheSamePhoneTextParses() throws {
    XCTAssertNil(try parseWorkout("null"))
    let plan = try parsePlan(
      """
      {"unit":"kg","fill":"#8C1D40","text":"#E0607E","up_next":{"template_id":"t","reason":"Chest recovered"},"templates":[{"id":"t","name":"Push","exercises":[
        {"exercise_id":"e","name":"Bench","kind":"weight_reps","superset_id":null,"rest_seconds":120,
         "step":2.5,"target":{"weight_kg":62.5,"reps":8,"seconds":null,"why":"Add 2.5 kg"},
         "sets":[{"tag":"normal","weight_kg":60,"reps":8,"seconds":null,"previous":{"weight_kg":60,"reps":6,"seconds":null}}]}]}]}
      """
    )
    let bench = plan.templates[0].exercises[0]
    XCTAssertEqual(62.5, bench.target?.weightKg)
    XCTAssertEqual(60, bench.sets[0].weightKg)
    XCTAssertNil(bench.sets[0].completedAt)
    XCTAssertEqual(6, bench.sets[0].previous?.reps)
    XCTAssertEqual("Chest recovered", plan.upNext?.reason)
    XCTAssertEqual([], plan.history)
  }

  func testAWorkoutEndedHereIsNotTakenUpAgainFromAPhoneThatHasntHeard() {
    let p = workout(exercise("a", [aSet("1")])).with { $0.id = "p"; $0.onPhone = true }
    let phone = p.with { $0.onPhone = false }
    // P is finished here while the phone, its app closed, still shows it running.
    var ended = ["p"]
    XCTAssertEqual(.keep, settle(nil, phone, ended: Set(ended)))

    // A second workout is started and ended here: P is still remembered.
    let q = workout(exercise("a", [aSet("2")])).with { $0.id = "q" }
    XCTAssertEqual(.keep, settle(q, phone, ended: Set(ended)))
    ended = stillEnded(ended + ["q"], takenIn: [], phoneId: "p")
    XCTAssertEqual(["p", "q"], ended)
    XCTAssertEqual(.keep, settle(nil, phone, ended: Set(ended)))

    // The phone takes P in. It's forgotten only once the phone no longer shows it.
    XCTAssertEqual(["p", "q"], stillEnded(ended, takenIn: ["p"], phoneId: "p"))
    XCTAssertEqual(["q"], stillEnded(ended, takenIn: ["p"], phoneId: nil))
  }

  func testTheSameWorkoutOnThePhoneMerges() {
    let mine = workout(exercise("a", [aSet("1", 500, reps: 5)]))
    let phone = workout(exercise("a", [aSet("1", 100, reps: 9)]))
    guard case .take(let taken) = settle(mine, phone, ended: []) else { return XCTFail("not taken") }
    XCTAssertEqual(5, taken.exercises[0].sets[0].reps)
    XCTAssertTrue(taken.onPhone)
    XCTAssertEqual(.keep, settle(taken, phone, ended: []))
  }

  func testAWorkoutStartedOnThePhoneIsTakenUp() {
    let phone = workout(exercise("a", [aSet("1")]))
    XCTAssertEqual(.take(phone.with { $0.onPhone = true }), settle(nil, phone, ended: []))
  }

  func testAnotherWorkoutOnThePhoneWaits() {
    let mine = workout(exercise("a", [aSet("1")]))
    let phone = mine.with { $0.id = "other" }
    XCTAssertEqual(.keep, settle(mine, phone, ended: []))
  }

  func testAWorkoutThePhoneEndedGoesButOneItNeverShowedStays() {
    let mine = workout(exercise("a", [aSet("1")]))
    XCTAssertEqual(.clear, settle(mine.with { $0.onPhone = true }, nil, ended: []))
    XCTAssertEqual(.keep, settle(mine, nil, ended: []))
    XCTAssertEqual(.clear, settle(mine, nil, ended: [mine.id]))
    XCTAssertEqual(.clear, settle(mine, mine.with { $0.id = "other" }, ended: [mine.id]))
    XCTAssertEqual(.keep, settle(nil, nil, ended: []))
  }

  func testOnlyTheLatestEndedWorkoutsAreRemembered() {
    let ended = (1...60).map { "w\($0)" }
    let kept = stillEnded(ended, takenIn: [], phoneId: nil)
    XCTAssertEqual(50, kept.count)
    XCTAssertEqual("w60", kept.last)
  }

  func testUncheckingTheSetThatStartedARestEndsIt() {
    let w = workout(exercise("a", [aSet("1"), aSet("2"), aSet("3")]))
      .complete(at(0, 0), now: 1000)
      .complete(at(0, 1), now: 2000)
    XCTAssertEqual(92_000, w.restEndsAt)

    let earlier = w.uncomplete(at(0, 0), now: 3000)
    XCTAssertEqual(92_000, earlier.restEndsAt)

    let latest = w.uncomplete(at(0, 1), now: 3000)
    XCTAssertNil(latest.restEndsAt)
    XCTAssertNil(latest.restSeconds)
    XCTAssertEqual(3000, latest.updatedAt)
  }

  func testUncheckingAfterRestIsOverLeavesItAlone() {
    let w = workout(exercise("a", [aSet("1"), aSet("2")])).complete(at(0, 0), now: 1000)
    XCTAssertEqual(91_000, w.uncomplete(at(0, 0), now: 95_000).restEndsAt)
  }

  func testSetsAreNumberedAmongAllButWarmUps() {
    let tags = ["warmup", "normal", "drop", "failure", "normal"]
    let e = exercise("a", tags.enumerated().map { i, tag in aSet("\(i)").with { $0.tag = tag } })
    XCTAssertEqual(["Warm-up", "1/4", "Drop Set", "To Failure", "4/4"], tags.indices.map(e.setLabel))
  }

  func testAListOfSetsMarksEachWithALetterOrItsNumber() {
    let sets = ["warmup", "normal", "drop", "failure", "normal"].enumerated().map { i, tag in aSet("\(i)").with { $0.tag = tag } }
    XCTAssertEqual(["W", "1", "D", "F", "4"], sets.indices.map(exercise("a", sets).setMark))
  }

  func testANameGoesWithoutItsEquipmentUnlessThatsWhatTellsTwoApart() {
    let named = { (name: String) in exercise(name, []).with { $0.name = name } }
    let (bar, bells, row) = (named("Bench Press (Barbell)"), named("Bench Press (Dumbbell)"), named("Row (Barbell)"))
    XCTAssertEqual("Bench Press", workout(bar, row, bar).shortName(bar))
    XCTAssertEqual("Bench Press (Barbell)", workout(bar, row, bells).shortName(bar))
    XCTAssertEqual("Row", workout(bar, row, bells).shortName(row))
  }

  func testASetHasADialForEachNumberItsLoggedIn() {
    let lifted = exercise("a", [aSet("1").with { $0.weightKg = nil }])
    XCTAssertEqual([.weight, .reps], lifted.fields())
    XCTAssertEqual([.seconds], lifted.with { $0.kind = "duration" }.fields())
    let bodyweight = lifted.with { $0.kind = "reps" }
    XCTAssertEqual([.reps], bodyweight.fields())
    // Until a set has some weight added, or taken off by a machine.
    XCTAssertEqual([.weight, .reps], bodyweight.with { $0.sets = [aSet("1").with { $0.weightKg = -20 }] }.fields())
  }

  func testADialIsTurnedInWhatItsNumbersAreShownIn() {
    let w = workout(exercise("a", [aSet("1", reps: 1).with { $0.weightKg = 60 }]).with { $0.step = 2.5 })
    let dial = { (w: Workout, field: Field, unit: String) in w.setAt(at(0, 0)).dial(field, w.exercises[0], unit) }

    XCTAssertEqual(Dial(value: 60, step: 2.5), dial(w, .weight, "kg"))
    let up = w.turned(at(0, 0), .weight, up: true, "kg", now: 9)
    XCTAssertEqual(Dial(value: 62.5, step: 2.5), dial(up, .weight, "kg"))
    XCTAssertEqual(9, up.setAt(at(0, 0)).updatedAt)
    XCTAssertEqual(1, dial(w, .weight, "kg").places(to: dial(up, .weight, "kg")), accuracy: 1e-9)
    let less = w.turned(at(0, 0), .weight, up: false, "lb", now: 9)
    XCTAssertEqual(-1, dial(w, .weight, "lb").places(to: dial(less, .weight, "lb")), accuracy: 1e-9)

    let none = w.turned(at(0, 0), .reps, up: false, "kg", now: 9)
    XCTAssertEqual(0, none.setAt(at(0, 0)).reps)
    XCTAssertEqual(0, none.turned(at(0, 0), .reps, up: false, "kg", now: 10).setAt(at(0, 0)).reps)
    let held = workout(plank(timed("1", nil)))
    XCTAssertEqual(5, held.turned(at(0, 0), .seconds, up: true, "kg", now: 9).setAt(at(0, 0)).seconds)
  }

  func testADialEndsAtZeroOrWhereItHasNoNumber() {
    XCTAssertEqual(-24, Dial(value: 60, step: 2.5).first)
    // The last turn back is a short one.
    XCTAssertEqual(-2, Dial(value: 3, step: 2.5).first)
    XCTAssertEqual(0, Dial(value: nil, step: 1).first)
  }

  func testAClockNeverRunsBelowZero() {
    XCTAssertEqual("0:00", formatClock(-3))
    XCTAssertEqual("1:05", formatClock(65))
    XCTAssertEqual("1:02:05", formatClock(3725))
  }

  private func plan(_ upNext: UpNext?, _ day: Millis?, takenIn: Set<String> = []) -> Plan {
    Plan(
      unit: "kg", fill: "#8C1D40", text: "#E0607E", upNext: upNext,
      templates: [Template(id: "t", name: "Push", exercises: [])], history: [], takenIn: takenIn, day: day
    )
  }

  func testUpNextKeepsItsReasonOnlyForItsDay() {
    let now = noon
    let today = startOfDay(now, calendar: testCalendar)
    let pick = UpNext(templateId: "t", reason: "Chest recovered")
    XCTAssertEqual(pick, plan(pick, today).upNextNow(now, finished: [], calendar: testCalendar))
    XCTAssertEqual(pick, plan(pick, today).upNextNow(now + 60_000, finished: [], calendar: testCalendar))
    XCTAssertEqual(
      UpNext(templateId: "t", reason: nil),
      plan(pick, today).upNextNow(now + day, finished: [], calendar: testCalendar)
    )
    // An older phone app doesn't say which day.
    XCTAssertEqual(pick, plan(pick, nil).upNextNow(now, finished: [], calendar: testCalendar))
    XCTAssertNil(plan(nil, today).upNextNow(now, finished: [], calendar: testCalendar))
  }

  func testUpNextGoesOnceItsBeenDoneHere() {
    let pick = UpNext(templateId: "t", reason: "Chest recovered")
    let done = workout(exercise("a", [aSet("1", 1, done: true)])).with { $0.templateId = "t"; $0.endedAt = 900 }
    XCTAssertNil(plan(pick, nil).upNextNow(0, finished: [done]))
    XCTAssertEqual(pick, plan(pick, nil).upNextNow(0, finished: [done.with { $0.templateId = "other" }]))
    // The phone has it now, and picked again knowing so.
    XCTAssertEqual(pick, plan(pick, nil, takenIn: ["w"]).upNextNow(0, finished: [done]))

    let planned = UpNext(templateId: nil, reason: nil, planned: Template(id: "", name: "Chest", exercises: []))
    XCTAssertNil(plan(planned, nil).upNextNow(0, finished: [done.with { $0.templateId = nil; $0.name = "Chest" }]))
    XCTAssertEqual(planned, plan(planned, nil).upNextNow(0, finished: [done.with { $0.templateId = nil }]))
  }

  func testTheUnitTravelsWithTheWorkout() throws {
    let template = Template(id: "t", name: "Push", exercises: [exercise("", [aSet("")])])
    let mine = template.start(now: 500, unit: "lb") { "id" }
    XCTAssertEqual("lb", mine.unit)
    XCTAssertEqual("lb", try parseWorkout(text(mine))?.unit)
    // An older phone app doesn't send one; a newer one's is the one to show.
    XCTAssertEqual("lb", mine.merge(mine.with { $0.unit = nil }).unit)
    XCTAssertEqual("kg", mine.merge(mine.with { $0.unit = "kg" }).unit)
  }

  func testATemplateThatWontReadCostsOnlyItself() throws {
    let plan = try parsePlan(
      """
      {"unit":"kg","fill":"#8C1D40","text":"#E0607E","up_next":{"template_id":"t","reason":null,"planned":{"exercises":7}},
        "templates":[{"id":"bad","name":"Broken","exercises":[{"name":"No id"}]},{"id":"t","name":"Push","exercises":[]}],
        "history":[{"id":"bad"}],"taken_in":["a"],"day":86400000}
      """
    )
    XCTAssertEqual(["t"], plan.templates.map(\.id))
    XCTAssertNil(plan.upNext)
    XCTAssertEqual(["a"], plan.takenIn)
    XCTAssertEqual(86_400_000, plan.day)
  }

  func testADocumentFromANewerPhoneAppIsRefusedAndAnOlderOneRead() throws {
    let newer = VERSION + 1
    XCTAssertThrowsError(try parsePlan(#"{"v":\#(newer),"templates":[]}"#)) { XCTAssertTrue($0 is NewerVersion) }
    XCTAssertThrowsError(try parseWorkout(#"{"v":\#(newer),"id":"w"}"#)) { XCTAssertTrue($0 is NewerVersion) }
    XCTAssertEqual([], try parsePlan(#"{"v":\#(VERSION),"templates":[]}"#).templates)
    XCTAssertNil(try parsePlan(##"{"unit":"lb","fill":"#000000","text":"#FFFFFF","templates":[]}"##).day)
  }

  func testAnExerciseKeepsItsOwnUnit() throws {
    func row(_ unit: String) -> String {
      """
      {"exercise_id":"e","name":"Leg Press","kind":"weight_reps","superset_id":null,"rest_seconds":90,"step":10,\(unit)
        "target":null,"sets":[{"tag":"normal","weight_kg":45.359237,"reps":10,"seconds":null,"previous":null}]}
      """
    }
    let units = [#""unit":"lb","#, "", #""unit":null,"#, #""unit":"stone","#]
    let plan = try parsePlan(
      """
      {"unit":"kg","templates":[{"id":"t","name":"Legs","exercises":[\(units.map(row).joined(separator: ","))]}],
        "history":[{"id":"h","template_id":null,"name":"Legs","started_at":1,"ended_at":2,"volume_kg":0,"record_count":0,
          "exercises":[\(row(units[0]))]}]}
      """
    )
    // Absent, null or anything this app doesn't know is the workout's own unit.
    XCTAssertEqual(["lb", nil, nil, nil], plan.templates.first?.exercises.map(\.unit))

    let started = plan.templates[0].start(now: 500, unit: plan.unit) { "id" }
    let read = try XCTUnwrap(try parseWorkout(text(started)))
    XCTAssertEqual(started, read)
    XCTAssertEqual(["lb", "kg", "kg", "kg"], read.exercises.map { $0.unitIn(read.unit!) })
    // Only an exercise with a unit of its own says so, which leaves the others as an older phone app knows them.
    let sent = try JSONSerialization.jsonObject(with: encodeWorkout(started)) as! [String: Any]
    XCTAssertEqual([true, false, false, false], (sent["exercises"] as! [[String: Any]]).map { $0["unit"] != nil })

    XCTAssertEqual(1, plan.history.count)
    let again = plan.history[0].copyWorkout(now: 900, unit: plan.unit) { "id" }
    XCTAssertEqual(["lb"], again.exercises.map(\.unit))
    XCTAssertEqual(
      ["lb"],
      again.with { $0.endedAt = 950 }.complete(at(0, 0), now: 920).toHistory().exercises.map(\.unit)
    )
    // The phone's exercise is the one kept, with its unit or without.
    XCTAssertEqual(
      [nil],
      again.merge(again.with { $0.exercises = $0.exercises.map { $0.with { $0.unit = nil } } }).exercises.map(\.unit)
    )
  }

  func testAnExercisesWeightsReadAndStepInItsUnit() {
    let press = exercise("a", [aSet("1").with { $0.weightKg = 45.359237 }]).with { $0.unit = "lb"; $0.step = 10 }
    let shownIn = press.unitIn("kg")
    XCTAssertEqual("lb", shownIn)
    XCTAssertEqual("kg", exercise("b", []).unitIn("kg"))
    let set = press.sets[0]
    XCTAssertEqual("100 × 8", formatValues(set.weightKg, set.reps, set.seconds, shownIn))
    XCTAssertEqual(110, displayWeight(stepWeight(set.weightKg, press.step, up: true, shownIn), shownIn), accuracy: 0.001)
  }

  private func timed(_ id: String, _ seconds: Int? = 60, done: Bool = false) -> SetRow {
    SetRow(id: id, tag: "normal", weightKg: nil, reps: nil, seconds: seconds, completedAt: done ? 1 : nil, updatedAt: 0)
  }

  private func plank(_ sets: SetRow...) -> ExerciseRow { exercise("p", sets).with { $0.kind = "duration" } }

  func testAStopwatchCountsWholeSecondsFromItsStart() {
    let running = Stopwatch(setId: "1", startedAt: 10_000)
    XCTAssertEqual(0, running.elapsed(10_999))
    XCTAssertEqual(1, running.elapsed(11_000))
    XCTAssertEqual(95, running.elapsed(105_400))
    // The clock was set back.
    XCTAssertEqual(0, running.elapsed(4000))
  }

  func testAStopwatchCountsTowardsTheSetsTimeElseLastTimes() {
    XCTAssertEqual(60, timed("1").timeToReach())
    XCTAssertEqual(45, timed("1", nil).with { $0.previous = Past(weightKg: nil, reps: nil, seconds: 45) }.timeToReach())
    XCTAssertNil(timed("1", 0).with { $0.previous = Past(weightKg: nil, reps: nil, seconds: 45) }.timeToReach())
    XCTAssertEqual(60, timed("1").with { $0.previous = Past(weightKg: nil, reps: nil, seconds: 45) }.timeToReach())
    XCTAssertNil(timed("1", nil).timeToReach())
  }

  func testReachingTheTimeIsSaidOnce() {
    XCTAssertFalse(justReached(60, before: 58, now: 59))
    XCTAssertTrue(justReached(60, before: 59, now: 60))
    XCTAssertFalse(justReached(60, before: 60, now: 61))
    // The screen was off as it passed.
    XCTAssertTrue(justReached(60, before: 10, now: 75))
    XCTAssertFalse(justReached(nil, before: 59, now: 60))
  }

  func testAStopwatchStartsOnATimedSetLeftToDo() {
    let w = workout(plank(timed("1", done: true), timed("2"), timed("3")), exercise("a", [aSet("4")]))
    XCTAssertNil(w.startStopwatch(at(0, 0), now: 1000).stopwatch)
    XCTAssertNil(w.startStopwatch(at(1, 0), now: 1000).stopwatch)

    let running = w.startStopwatch(at(0, 1), now: 1000)
    XCTAssertEqual(Stopwatch(setId: "2", startedAt: 1000), running.stopwatch)
    XCTAssertEqual(at(0, 1), running.stopwatchAt())
    XCTAssertEqual(60, running.stopwatchTarget())
    XCTAssertEqual(61_000, running.stopwatchReachesAt())
    // Nothing the phone needs to hear of.
    XCTAssertEqual(w.updatedAt, running.updatedAt)
    // Only one runs: another takes its place.
    XCTAssertEqual(Stopwatch(setId: "3", startedAt: 5000), running.startStopwatch(at(0, 2), now: 5000).stopwatch)
  }

  func testAStopwatchWithNoTimeToReachHasNoAlarm() {
    let w = workout(plank(timed("1", nil))).startStopwatch(at(0, 0), now: 1000)
    XCTAssertNil(w.stopwatchTarget())
    XCTAssertNil(w.stopwatchReachesAt())
    XCTAssertNil(workout(plank(timed("1"))).stopwatchReachesAt())
  }

  func testStoppingWritesTheTimeAndChecksTheSetAsByHand() {
    let w = workout(plank(timed("1"), timed("2")), updatedAt: 1).startStopwatch(at(0, 0), now: 1000)
    let stopped = w.stopStopwatch(now: 73_900)
    let byHand = w.withSet(at(0, 0), now: 73_900) { $0.with { $0.seconds = 72 } }.complete(at(0, 0), now: 73_900)

    XCTAssertEqual(72, stopped.exercises[0].sets[0].seconds)
    XCTAssertEqual(73_900, stopped.exercises[0].sets[0].completedAt)
    XCTAssertEqual(73_900 + 90_000, stopped.restEndsAt)
    XCTAssertNil(stopped.stopwatch)
    XCTAssertEqual(byHand, stopped)
    XCTAssertEqual(stopped, stopped.stopStopwatch(now: 80_000))
  }

  func testAStopwatchStoppedBeforeASecondLeavesTheSetAlone() {
    let w = workout(plank(timed("1")))
    XCTAssertEqual(w, w.startStopwatch(at(0, 0), now: 1000).stopStopwatch(now: 1900))
  }

  func testAStopwatchGoesWhenItsSetIsCheckedOrDeleted() {
    let w = workout(plank(timed("1"), timed("2"))).startStopwatch(at(0, 0), now: 1000)
    // By hand, which keeps the time the set had.
    let checked = w.complete(at(0, 0), now: 5000)
    XCTAssertNil(checked.stopwatch)
    XCTAssertEqual(60, checked.exercises[0].sets[0].seconds)
    // Another set checked leaves it running.
    XCTAssertEqual(w.stopwatch, w.complete(at(0, 1), now: 5000).stopwatch)

    let onPhone = workout(plank(timed("1"), timed("2")))
    XCTAssertEqual(w.stopwatch, w.merge(onPhone).stopwatch)
    XCTAssertEqual(.keep, settle(w.with { $0.onPhone = true }, onPhone, ended: []))
    let checkedThere = workout(plank(timed("1", done: true).with { $0.updatedAt = 9 }, timed("2")))
    XCTAssertNil(w.merge(checkedThere).stopwatch)
    XCTAssertNil(w.merge(workout(plank(timed("2")))).stopwatch)
  }

  func testARunningStopwatchIsKeptWithTheWorkout() throws {
    let w = workout(plank(timed("1"))).startStopwatch(at(0, 0), now: 1000)
    XCTAssertEqual(w, try parseWorkout(text(w)))
    let stopped = try JSONSerialization.jsonObject(with: encodeWorkout(w.stopStopwatch(now: 9000))) as! [String: Any]
    XCTAssertNil(stopped["stopwatch"])
    // One that won't read costs the stopwatch, not the workout.
    var broken = try JSONSerialization.jsonObject(with: encodeWorkout(w)) as! [String: Any]
    broken["stopwatch"] = ["set_id": 7]
    let brokenText = String(decoding: try JSONSerialization.data(withJSONObject: broken), as: UTF8.self)
    XCTAssertEqual(w.with { $0.stopwatch = nil }, try parseWorkout(brokenText))
  }

  func testTheAlwaysOnDisplaySaysWhereASetStands() {
    let w = workout(exercise("a", [aSet("1", 1000, done: true), aSet("2")]), plank(timed("3")))
    XCTAssertEqual("1/2 · Done", w.glance(at(0, 0), now: 2000))
    XCTAssertEqual("2/2", w.glance(at(0, 1), now: 2000))
    // A rest shows on the set it leads to, until its time has gone by.
    let resting = w.withRest(60_000, seconds: 58, now: 2000)
    XCTAssertEqual("2/2 · Rest", resting.glance(at(0, 1), now: 59_999))
    XCTAssertEqual("2/2", resting.glance(at(0, 1), now: 60_000))
    XCTAssertEqual("1/1 · Timing", w.startStopwatch(at(1, 0), now: 3000).glance(at(1, 0), now: 4000))
  }

  /** `src/db/watch.test.ts` writes this file from what the phone really sends. */
  func testWhatThePhoneSendsReads() throws {
    let sent = try JSONSerialization.jsonObject(with: fixture("phone.json")) as! [String: Any]
    let plan = try parsePlan(String(decoding: try JSONSerialization.data(withJSONObject: sent["plan"]!), as: UTF8.self))
    let workout = try XCTUnwrap(
      try parseWorkout(String(decoding: try JSONSerialization.data(withJSONObject: sent["workout"]!), as: UTF8.self))
    )

    XCTAssertEqual("kg", plan.unit)
    XCTAssertEqual(1_793_923_200_000, plan.day)
    XCTAssertEqual("Chest recovered", plan.upNext?.reason)
    XCTAssertEqual(1, plan.templates.count)
    let push = plan.templates[0]
    XCTAssertEqual(plan.upNext?.templateId, push.id)
    XCTAssertEqual(1, push.exercises.count)
    let bench = push.exercises[0]
    XCTAssertEqual("Bench Press (Barbell)", bench.name)
    XCTAssertEqual(120, bench.restSeconds)
    XCTAssertEqual(2.5, bench.step)
    XCTAssertEqual(55, bench.target?.weightKg)
    XCTAssertEqual([Past(weightKg: 60, reps: 8, seconds: nil)], bench.sets.map(\.previous))
    XCTAssertEqual("chest", push.body)
    XCTAssertEqual(1, plan.history.count)
    let past = plan.history[0]
    XCTAssertEqual(push.id, past.templateId)
    XCTAssertEqual("chest", past.body)
    XCTAssertEqual(480, past.volumeKg)
    XCTAssertEqual([past.id], plan.takenIn)

    XCTAssertEqual("kg", workout.unit)
    XCTAssertEqual(push.id, workout.templateId)
    XCTAssertNil(workout.endedAt)
    XCTAssertEqual(1, workout.exercises.count)
    let sets = workout.exercises[0].sets
    XCTAssertEqual([true, false], sets.map(\.done))
    XCTAssertEqual(Past(weightKg: 60, reps: 8, seconds: nil), sets[0].previous)
    XCTAssertEqual(workout, try parseWorkout(text(workout)))
    // Started from the plan, it's a workout the phone's own would merge with.
    let started = push.start(now: 500, unit: plan.unit) { "id" }
    XCTAssertEqual(started.exercises.map(\.exerciseId), workout.exercises.map(\.exerciseId))
  }

  func testKeepBeatKeepsOneEvery5sAndEveryNewHigh() {
    var kept: [Beat] = []
    func offer(_ at: Millis, _ bpm: Int) -> Bool {
      let keep = keepBeat(kept, Beat(at: at, bpm: bpm))
      if keep { kept.append(Beat(at: at, bpm: bpm)) }
      return keep
    }

    XCTAssertTrue(offer(0, 100))
    XCTAssertFalse(offer(1_000, 99))
    XCTAssertTrue(offer(2_000, 120))  // higher than every one kept
    XCTAssertFalse(offer(3_000, 120))  // as high, not higher
    XCTAssertTrue(offer(7_000, 90))  // 5 s after the last kept
    XCTAssertFalse(offer(7_000, 150))  // not after the last kept
    XCTAssertFalse(offer(6_000, 150))
    XCTAssertFalse(offer(20_000, 0))
    XCTAssertFalse(offer(20_000, -1))
    XCTAssertFalse(offer(20_000, 301))
    XCTAssertTrue(offer(20_000, 300))
    XCTAssertEqual([0, 2_000, 7_000, 20_000], kept.map(\.at))
  }

  func testTheLiveLineIsTheTwoMinutesUpToTheNewest() {
    let beats = [Beat(at: 0, bpm: 90), Beat(at: 9_999, bpm: 91), Beat(at: 10_000, bpm: 92), Beat(at: 70_000, bpm: 93), Beat(at: 130_000, bpm: 94)]
    XCTAssertEqual([10_000, 70_000, 130_000], beats.window().map(\.at))
    XCTAssertEqual([], [Beat]().window())
  }

  func testAReadingIsLiveForQuiet() {
    XCTAssertEqual(120, liveHeart(Beat(at: 1_000, bpm: 120), 1_000 + QUIET)?.bpm)
    XCTAssertNil(liveHeart(Beat(at: 1_000, bpm: 120), 1_001 + QUIET))
    XCTAssertNil(liveHeart(nil, 0))
  }

  func testTheWatchShowsTheNewestReadingAfterWhatsKept() {
    let kept = [Beat(at: 0, bpm: 90), Beat(at: 5_000, bpm: 91), Beat(at: 125_000, bpm: 92)]
    XCTAssertEqual([125_000, 127_000], liveLine(kept, Beat(at: 127_000, bpm: 93)).map(\.at))
    XCTAssertEqual([5_000, 125_000], liveLine(kept, Beat(at: 125_000, bpm: 92)).map(\.at))
    XCTAssertEqual([Beat(at: 1, bpm: 60)], liveLine([], Beat(at: 1, bpm: 60)))
  }

  func testTheWatchSendsWhileTheLeaseLastsAndOnlyWhatsNew() {
    let asked: Millis = 100_000
    let until = asked + HEART_LEASE
    let kept = [Beat(at: asked - 2_000, bpm: 120)]
    let latest = kept.last!

    XCTAssertTrue(sendsLive(kept, latest, now: asked, leaseUntil: until, lastSent: nil))
    XCTAssertFalse(sendsLive(kept, latest, now: asked + 1_000, leaseUntil: until, lastSent: asked - 2_000))  // already sent
    let later = Beat(at: asked + 3_000, bpm: 121)
    XCTAssertTrue(sendsLive(kept + [later], later, now: asked + 3_000, leaseUntil: until, lastSent: asked - 2_000))
    let high = Beat(at: asked + 1_000, bpm: 140)
    XCTAssertFalse(sendsLive(kept + [high], high, now: asked + 1_000, leaseUntil: until, lastSent: asked - 2_000))  // under 5 s
    XCTAssertFalse(sendsLive(kept, latest, now: until, leaseUntil: until, lastSent: nil))  // the lease has run out
    XCTAssertTrue(sendsLive(kept, Beat(at: until - 1, bpm: 120), now: until - 1, leaseUntil: until, lastSent: nil))
    XCTAssertFalse(sendsLive(kept, latest, now: asked - 2_000 + QUIET + 1, leaseUntil: until, lastSent: nil))  // no live reading
    XCTAssertFalse(sendsLive([], Beat(at: asked, bpm: 120), now: asked, leaseUntil: until, lastSent: nil))  // nothing kept yet
  }

  func testMeasuringStopsSixHoursAfterTheStart() {
    var started = workout()
    started.startedAt = 1_000
    XCTAssertTrue(started.measuredAt(1_000 + HEART_LONGEST - 1))
    XCTAssertFalse(started.measuredAt(1_000 + HEART_LONGEST))
  }

  func testHeartRunsBreakAtGapsAndKeepLoneReadings() {
    let beats = [Beat(at: 0, bpm: 90), Beat(at: 30_000, bpm: 91), Beat(at: 60_001, bpm: 92), Beat(at: 200_000, bpm: 93), Beat(at: 205_000, bpm: 94)]
    XCTAssertEqual([2, 1, 2], heartRuns(beats, gap: LIVE_GAP).map(\.count))
    XCTAssertEqual([], heartRuns([], gap: LIVE_GAP))
  }

  func testHeartScaleIsAtLeastTenWide() {
    XCTAssertTrue(heartScale([Beat(at: 0, bpm: 110), Beat(at: 1, bpm: 140)]) == (110, 140))
    XCTAssertTrue(heartScale([Beat(at: 0, bpm: 118), Beat(at: 1, bpm: 122)]) == (115, 125))
    XCTAssertTrue(heartScale([Beat(at: 0, bpm: 120)]) == (115, 125))
  }

  func testWhatTheWatchSendsOfTheHeartReads() throws {
    let golden = try fixture("watch-heart.json")
    let (id, beats) = try parseHeart(String(decoding: golden, as: UTF8.self))

    // Read as written, nothing cleaned: the phone decides what to keep.
    XCTAssertEqual("id-heart-workout", id)
    XCTAssertEqual(7, beats.count)
    XCTAssertEqual(Beat(at: 1_794_938_410_000, bpm: 0), beats[3])
    // Written back key for key, compared by what each says, so spacing and order don't count.
    XCTAssertEqual(try canonical(golden), try canonical(Data(heartJson(workoutId: id, beats: beats).utf8)))
  }

  func testHeartFromANewerPhoneAppWaits() throws {
    XCTAssertThrowsError(try parseHeart(#"{"v":\#(VERSION + 1),"workout_id":"w","samples":[]}"#)) { error in
      XCTAssertTrue(error is NewerVersion)
    }
    let (id, beats) = try parseHeart(#"{"workout_id":"w","samples":[[1,60]]}"#)
    XCTAssertEqual("w", id)
    XCTAssertEqual([Beat(at: 1, bpm: 60)], beats)
  }
}

/** A workout as the watch writes it. */
func text(_ workout: Workout) throws -> String { String(decoding: try encodeWorkout(workout), as: UTF8.self) }

/** A file from `fixtures/watch-sync/`, which the phone's tests and the Wear app's read too. */
func fixture(_ name: String) throws -> Data {
  let root = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()  // WatchCoreTests
    .deletingLastPathComponent()  // targets
    .deletingLastPathComponent()
  return try Data(contentsOf: root.appendingPathComponent("fixtures/watch-sync/\(name)"))
}
