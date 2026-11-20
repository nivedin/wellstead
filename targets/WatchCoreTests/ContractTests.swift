import Foundation
import XCTest

@testable import WellsteadWatchCore

/**
 * What the three apps agree on, from the files in `fixtures/watch-sync/`. The phone's tests and the
 * Wear app's `ContractTest` read the same files.
 */
final class ContractTests: XCTestCase {
  /** The watch's own workout reads and writes back to the same document, key for key and null for null. */
  func testTheWatchsWorkoutRoundTrips() throws {
    let golden = try fixture("watch-workout.json")
    let workout = try XCTUnwrap(try parseWorkout(String(decoding: golden, as: UTF8.self)))

    XCTAssertEqual(try canonical(golden), try canonical(encodeWorkout(workout)))

    XCTAssertTrue(workout.onPhone)
    XCTAssertEqual("kg", workout.unit)
    XCTAssertEqual(workout.exercises[2].sets[0].id, workout.stopwatch?.setId)
    XCTAssertEqual(["warmup", "normal", "drop", "failure"], workout.exercises[0].sets.map(\.tag))
    XCTAssertEqual(["Warm-up", "1/3", "Drop Set", "To Failure"], workout.exercises[0].sets.indices.map(workout.exercises[0].setLabel))
    let help = workout.exercises[1]
    XCTAssertEqual("lb", help.unit)
    XCTAssertEqual("−50 × 8", formatValues(help.sets[0].weightKg, help.sets[0].reps, nil, help.unitIn(workout.unit!)))
    XCTAssertEqual(-55, displayWeight(stepWeight(help.sets[0].weightKg, help.step, up: true, "lb"), "lb"), accuracy: 0.001)
    XCTAssertNil(workout.exercises[0].sets[2].weightKg)
    XCTAssertEqual(45, workout.exercises[2].sets[1].timeToReach())
    XCTAssertEqual(workout.stopwatch.map { $0.startedAt + 60_000 }, workout.stopwatchReachesAt())
  }

  /** Every case in `logic-cases.json`, which the Wear app's tests answer too. */
  func testTheSameAnswersAsWear() throws {
    var cases = try JSONSerialization.jsonObject(with: fixture("logic-cases.json")) as! [String: Any]
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try XCTUnwrap(TimeZone(identifier: cases.removeValue(forKey: "zone") as! String))
    let locale = Locale(identifier: cases.removeValue(forKey: "locale") as! String)
    cases["about"] = nil

    let runs: [String: ([Any]) -> Any?] = [
      "formatNumber": { formatNumber(double($0[0])!) },
      "formatWeight": { formatWeight(double($0[0])!) },
      "displayWeight": { displayWeight(double($0[0])!, $0[1] as! String) },
      "stepWeight": { stepWeight(double($0[0]), double($0[1])!, up: $0[2] as! Bool, $0[3] as! String) },
      "formatValues": { formatValues(double($0[0]), int($0[1]), int($0[2]), $0[3] as! String) },
      "formatClock": { formatClock(int64($0[0])!) },
      "formatMinutes": { formatMinutes(int64($0[0])!) },
      "setsLabel": { setsLabel(int($0[0])!) },
      "formatVolume": { formatVolume(double($0[0])!, $0[1] as! String, locale: locale) },
      "elapsed": { Stopwatch(setId: "", startedAt: int64($0[0])!).elapsed(int64($0[1])!) },
      "justReached": { justReached(int($0[0]), before: int($0[1])!, now: int($0[2])!) },
      "timeToReach": { args in
        SetRow(
          id: "", tag: "normal", weightKg: nil, reps: nil, seconds: int(args[0]), completedAt: nil, updatedAt: 0,
          previous: Past(weightKg: nil, reps: nil, seconds: int(args[1]))
        ).timeToReach()
      },
      "setLabel": { args in
        let tags = args[0] as! [String]
        let sets = tags.enumerated().map { SetRow(id: "\($0)", tag: $1, weightKg: nil, reps: nil, seconds: nil, completedAt: nil, updatedAt: 0) }
        return ExerciseRow(
          id: "", exerciseId: "", name: "", kind: "weight_reps", supersetId: nil, restSeconds: 0, step: 0, target: nil, sets: sets
        ).setLabel(int(args[1])!)
      },
      "startOfDay": { startOfDay(int64($0[0])!, calendar: calendar) },
      "dayLabel": { dayLabel(int64($0[0])!, now: int64($0[1])!, calendar: calendar, locale: locale) },
    ]
    // A function added to the table needs a runner here, and in `ContractTest.kt`.
    XCTAssertEqual(Set(cases.keys), Set(runs.keys))

    var count = 0
    for (name, list) in cases {
      guard let run = runs[name] else { continue }
      for item in list as! [[String: Any]] {
        let args = item["in"] as! [Any]
        let got = run(args)
        let want = item["out"]!
        let message = "\(name)(\(args)) gave \(String(describing: got))"
        switch want {
        case is NSNull: XCTAssertNil(got, message)
        case let want as String: XCTAssertEqual(want, got as? String, message)
        case let want as NSNumber where CFGetTypeID(want) == CFBooleanGetTypeID(): XCTAssertEqual(want.boolValue, got as? Bool, message)
        case let want as NSNumber:
          if let got = got as? Double { XCTAssertEqual(want.doubleValue, got, accuracy: 1e-6, message) }
          else if let got = got as? Int { XCTAssertEqual(want.intValue, got, message) }
          else if let got = got as? Int64 { XCTAssertEqual(want.int64Value, got, message) }
          else { XCTFail(message) }
        default: XCTFail("\(name): \(want) isn't a value the table can hold")
        }
        count += 1
      }
    }
    XCTAssertGreaterThan(count, 50)
  }
}

/** The same JSON as text with its keys in order, so two documents compare by what they say. */
func canonical(_ data: Data) throws -> String {
  let json = try JSONSerialization.jsonObject(with: data)
  return String(decoding: try JSONSerialization.data(withJSONObject: json, options: [.sortedKeys, .prettyPrinted]), as: UTF8.self)
}

private func double(_ value: Any) -> Double? { (value as? NSNumber)?.doubleValue }
private func int(_ value: Any) -> Int? { (value as? NSNumber)?.intValue }
private func int64(_ value: Any) -> Int64? { (value as? NSNumber)?.int64Value }
