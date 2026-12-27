import Foundation
import XCTest

@testable import WellsteadWatchCore

/**
 * Every time is 64 bits. `Int` is 32 on the arm64_32 watches (Series 4 to 8 and SE), where today's
 * date in milliseconds overflows it: a build for the Simulator or a newer watch doesn't show that.
 * Each line below stops compiling if its field is made an `Int`.
 */
final class TypeTests: XCTestCase {
  func testEveryTimeIsSixtyFourBits() throws {
    let workout = try XCTUnwrap(try parseWorkout(String(decoding: try fixture("watch-workout.json"), as: UTF8.self)))
    let _: Int64 = workout.startedAt
    let _: Int64? = workout.endedAt
    let _: Int64? = workout.restEndsAt
    let _: Int64 = workout.updatedAt
    let _: Int64? = workout.stopwatch?.startedAt
    let set = workout.exercises[0].sets[0]
    let _: Int64? = set.completedAt
    let _: Int64 = set.updatedAt

    let sent = try JSONSerialization.jsonObject(with: fixture("phone.json")) as! [String: Any]
    let plan = try parsePlan(String(decoding: try JSONSerialization.data(withJSONObject: sent["plan"]!), as: UTF8.self))
    let _: Int64? = plan.day
    let entry = try XCTUnwrap(plan.history.first)
    let _: Int64 = entry.startedAt
    let _: Int64 = entry.endedAt

    let _: Int64 = startOfDay(workout.startedAt)
    let _: Int64? = workout.stopwatchReachesAt()
    let _: Int64 = millis(Date())
  }

  /** Past 2^31, and past 2^32, read and write back whole. */
  func testDatesBeyondThirtyTwoBitsSurviveARoundTrip() throws {
    let far: Millis = 4_102_444_800_000  // 2100
    XCTAssertGreaterThan(far, Millis(UInt32.max))
    let workout = Workout(
      id: "w", templateId: nil, name: "Far", startedAt: far, endedAt: far + 1, discarded: false,
      restEndsAt: far + 2, restSeconds: 90, updatedAt: far + 3, exercises: [],
      stopwatch: nil
    )
    XCTAssertEqual(workout, try parseWorkout(text(workout)))
    XCTAssertEqual(far + 90_000, workout.with { $0.restEndsAt = far }.adjustRest(90, now: far).restEndsAt)
  }
}
