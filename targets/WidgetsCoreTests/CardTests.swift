import XCTest

@testable import WellsteadWidgetsCore

/** What the card does with a tap, from the cases Android's card runs too: `fixtures/workout-card/`. */
final class CardTests: XCTestCase {
  private struct Cases: Decodable { let cases: [Case] }
  private struct Case: Decodable {
    struct Tapped: Decodable {
      struct Told: Decodable { var seconds: Int?; var to: Millis? }
      struct Alert: Decodable { let id, title, body: String; let at: Millis }
      let kind: CardTap.Kind
      let set: String
      let at: Millis
      let state: CardState?
      var tap: Told?
      var alert: Alert?
    }
    let name: String
    let now: Millis
    var rest: CardRest?
    var heldFrom: Millis?
    /** How many of the plan's sets are done already. */
    var skip: Int?
    /** They've turned a rest's end off. */
    var quiet: Bool?
    var silent: Bool?
    let opening: CardState
    let taps: [Tapped]
  }

  private func file(_ name: String) throws -> Data {
    let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    return try Data(contentsOf: root.appendingPathComponent("fixtures/workout-card/\(name)"))
  }

  private func plan(rest: CardRest? = nil, heldFrom: Millis? = nil, skip: Int = 0, quiet: Bool = false) throws -> CardPlan {
    let plan = try JSONDecoder().decode(CardPlan.self, from: file("plan.json"))
    return CardPlan(
      workout: plan.workout, name: plan.name, startedAt: plan.startedAt, done: plan.done + skip, of: plan.of,
      sets: Array(plan.sets.dropFirst(skip)), rest: rest, heldFrom: heldFrom, look: plan.look, quiet: quiet)
  }

  func testEveryCase() throws {
    for one in try JSONDecoder().decode(Cases.self, from: file("cases.json")).cases {
      let plan = try plan(rest: one.rest, heldFrom: one.heldFrom, skip: one.skip ?? 0, quiet: one.quiet ?? false)
      var state = plan.opening(at: one.now)
      XCTAssertEqual(state, one.opening, one.name)
      if one.silent == true { XCTAssertNil(plan.alert(in: state, at: one.now), one.name) }

      for (i, step) in one.taps.enumerated() {
        let at = "\(one.name), tap \(i + 1)"
        let done = plan.tapped(step.kind, set: step.set, in: state, at: step.at, id: "id")
        XCTAssertEqual(done?.state, step.state, at)
        guard let done else { continue }
        XCTAssertEqual(done.tap, CardTap(id: "id", workout: plan.workout, set: step.set, kind: step.kind, at: step.at, seconds: step.tap?.seconds, to: step.tap?.to), at)
        state = done.state
        let alert = plan.alert(in: state, at: step.at)
        XCTAssertEqual(alert?.id, step.alert?.id, at)
        XCTAssertEqual(alert?.title, step.alert?.title, at)
        XCTAssertEqual(alert?.body, step.alert?.body, at)
        XCTAssertEqual(alert?.at, step.alert?.at, at)
      }
    }
  }

  func testTheAppsWordWaitsForTapsItHasNotHeardOf() throws {
    let plan = try plan()
    let start = plan.startedAt
    var memory = CardMemory(plan: plan, state: plan.opening(at: start), askedAt: start)
    XCTAssertTrue(memory.tap(.log, set: "set-1", at: start + 1000, id: "a"))
    let after = memory.state

    // Read before the tap was written down.
    XCTAssertFalse(memory.take(plan, written: [], seen: true, at: start + 1100))
    XCTAssertEqual(memory.state, after)
    XCTAssertEqual(memory.taps.map(\.id), ["a"])

    // A second tap while the first was being written down.
    XCTAssertTrue(memory.tap(.skip, set: "set-2", at: start + 1200, id: "b"))
    let skipped = memory.state
    let logged = try self.plan(rest: CardRest(from: start + 1000, to: start + 91_000, quiet: false), skip: 1)
    XCTAssertFalse(memory.take(logged, written: ["a"], seen: true, at: start + 1300))
    XCTAssertEqual(memory.state, skipped)
    XCTAssertEqual(memory.taps.map(\.id), ["b"])

    let whole = try self.plan(skip: 1)
    XCTAssertTrue(memory.take(whole, written: ["a", "b"], seen: true, at: start + 1400))
    XCTAssertEqual(memory.state, CardState())
    XCTAssertEqual(memory.taps, [])
    XCTAssertEqual(memory.askedAt, start)
  }

  func testARestThatRanOutIsSaidUntilItsSeen() throws {
    let start = try plan().startedAt
    let resting = try plan(rest: CardRest(from: start, to: start + 90_000, quiet: false), skip: 1)
    let ended = try plan(skip: 1)
    let over = CardState(phase: .rest, at: 0, from: start, to: start + 90_000)
    var memory = CardMemory(plan: resting, state: resting.opening(at: start))

    // Ended by the app as it ran out, behind another or on a locked phone.
    XCTAssertTrue(memory.take(ended, written: [], seen: false, at: start + 90_020))
    XCTAssertEqual(memory.state, over)
    XCTAssertTrue(memory.plan.over(memory.state, at: start + 90_020))
    // Another set's turn, or the app opened.
    var moved = memory
    XCTAssertTrue(moved.take(try plan(skip: 2), written: [], seen: false, at: start + 95_000))
    XCTAssertEqual(moved.state, CardState())
    XCTAssertTrue(memory.take(ended, written: [], seen: true, at: start + 95_000))
    XCTAssertEqual(memory.state, CardState())
    // Skipped before its time.
    memory = CardMemory(plan: resting, state: resting.opening(at: start))
    XCTAssertTrue(memory.take(ended, written: [], seen: false, at: start + 30_000))
    XCTAssertEqual(memory.state, CardState())
  }

  func testMemoryIsReadBackWhole() throws {
    let plan = try plan()
    var memory = CardMemory(plan: plan, state: plan.opening(at: plan.startedAt))
    XCTAssertTrue(memory.tap(.log, set: "set-1", at: plan.startedAt + 1000, id: "a"))
    XCTAssertEqual(try JSONDecoder().decode(CardMemory.self, from: JSONEncoder().encode(memory)), memory)
  }
}
