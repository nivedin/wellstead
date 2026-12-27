import XCTest

@testable import WellsteadWatchCore

/** The screens' countdowns: what they show, and when they change. */
final class TimeTests: XCTestCase {
  func testTheTimeLeftRoundsUpAndStopsAtZero() {
    XCTAssertEqual(90, secondsLeft(90_000, 0))
    XCTAssertEqual(90, secondsLeft(90_000, 1))
    XCTAssertEqual(1, secondsLeft(90_000, 89_999))
    XCTAssertEqual(0, secondsLeft(90_000, 90_000))
    XCTAssertEqual(0, secondsLeft(90_000, 95_000))
  }

  func testTicksFallOnTheEndsWholeSeconds() {
    let endsAt: Millis = 1_800_000_090_250
    let now: Millis = 1_800_000_000_700
    let start = millis(ticks(to: endsAt, now: now))
    XCTAssertLessThanOrEqual(start, now)
    XCTAssertGreaterThan(start, now - 1000)
    XCTAssertEqual(0, (endsAt - start) % 1000)
    // Each tick shows a second less, and the count changes on the tick.
    XCTAssertEqual(secondsLeft(endsAt, start) - 1, secondsLeft(endsAt, start + 1000))
    XCTAssertEqual(secondsLeft(endsAt, start + 1000), secondsLeft(endsAt, start + 1999))
  }

  func testTicksForARestAlreadyOverStartJustPastTheEnd() {
    let start = millis(ticks(to: 1_000, now: 5_000))
    XCTAssertEqual(0, start)
    XCTAssertEqual(0, secondsLeft(1_000, start + 1000))
  }
}
