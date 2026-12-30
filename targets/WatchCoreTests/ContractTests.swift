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
      "dialAt": { Dial(value: double($0[0]), step: double($0[1])!, help: $0[2] as! Bool).at(int($0[3])!) },
      "place": { args in
        Wheel(radius: double(args[0])!, degrees: double(args[1])!, big: double(args[2])!, near: double(args[3])!)
          .place(double(args[4])!, int(args[5])!).map { [$0.down, $0.size, $0.wide, $0.tall, $0.light] }
      },
      "lean": { lean(double($0[0])!) },
      "heartLines": { args in
        let beats = (args[0] as! [[Any]]).map { Beat(at: int64($0[0])!, bpm: int($0[1])!) }
        return HeartPlace(top: double(args[2])!, low: double(args[3])!, right: double(args[4])!)
          .lines(beats, until: int64(args[1])!)
          .map { line in line.map { [$0.x, $0.y] } }
      },
      "slopes": { slopes(points($0[0])) },
      "heightAt": { heightAt(double($0[0])!, points($0[1])) },
      "splitName": { args in
        let (name, with) = splitName(args[0] as! String)
        return [name, with] as [String?]
      },
    ]
    // A function added to the table needs a runner here, and in `ContractTest.kt`.
    XCTAssertEqual(Set(cases.keys), Set(runs.keys))

    var count = 0
    for (name, list) in cases {
      guard let run = runs[name] else { continue }
      for item in list as! [[String: Any]] {
        let args = item["in"] as! [Any]
        let got = run(args)
        same("\(name)(\(args)) gave \(String(describing: got))", item["out"]!, got)
        count += 1
      }
    }
    XCTAssertGreaterThan(count, 50)
  }
}

private func same(_ message: String, _ want: Any, _ got: Any?) {
  switch want {
  case is NSNull: XCTAssertNil(got, message)
  case let want as String: XCTAssertEqual(want, got as? String, message)
  case let want as NSNumber where CFGetTypeID(want) == CFBooleanGetTypeID(): XCTAssertEqual(want.boolValue, got as? Bool, message)
  case let want as NSNumber:
    if let got = got as? Double { XCTAssertEqual(want.doubleValue, got, accuracy: 1e-6, message) }
    else if let got = got as? Int { XCTAssertEqual(want.intValue, got, message) }
    else if let got = got as? Int64 { XCTAssertEqual(want.int64Value, got, message) }
    else { XCTFail(message) }
  case let want as [Any]:
    // Each as an optional of its own, so a nil in the list is one here too.
    let got = (got as? [Any?]) ?? (got as? [Any])?.map(Optional.some) ?? []
    XCTAssertEqual(want.count, got.count, message)
    for (want, got) in zip(want, got) { same(message, want, got) }
  default: XCTFail("\(message): \(want) isn't a value the table can hold")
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
private func points(_ value: Any) -> [WellsteadWatchCore.Point] {
  (value as! [[Any]]).map { WellsteadWatchCore.Point(x: double($0[0])!, y: double($0[1])!) }
}
