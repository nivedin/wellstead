import XCTest

@testable import WellsteadWidgetsCore

/** What the widgets make of a day, from the cases Android's do too: `fixtures/home-widgets/`. */
final class HomeTests: XCTestCase {
  private struct Cases: Decodable {
    struct Reminder: Decodable {
      let name: String
      let kind: HomeTap.Kind
      let at: Millis
      let taps: [HomeTap]
      let `is`: String
    }
    let cases: [Case]
    let reminders: [Reminder]
  }
  private struct Case: Decodable {
    struct Steps: Decodable { let days: [Int]; let today: Int? }
    let name: String
    let now: Millis
    let taps: [HomeTap]
    let day: Int?
    let protein: Int
    let water: Int
    let steps: Steps?
  }

  private func file(_ name: String) throws -> Data {
    let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    return try Data(contentsOf: root.appendingPathComponent("fixtures/home-widgets/\(name)"))
  }

  func testEveryCase() throws {
    let data = try JSONDecoder().decode(HomeData.self, from: file("home.json"))
    XCTAssertEqual(data.days.count, 14)
    for one in try JSONDecoder().decode(Cases.self, from: file("cases.json")).cases {
      let home = Home(data: data, taps: one.taps)
      XCTAssertEqual(home.day(at: one.now), one.day.map { data.days[$0] }, one.name)
      XCTAssertEqual(home.amount(.protein, at: one.now), one.protein, one.name)
      XCTAssertEqual(home.amount(.water, at: one.now), one.water, one.name)
      let steps = home.steps(at: one.now)
      XCTAssertEqual(steps?.days, one.steps?.days, one.name)
      XCTAssertEqual(steps?.today, one.steps?.today, one.name)
    }
  }

  func testAReminderKnowsWhatsBeenLoggedSince() throws {
    let data = try JSONDecoder().decode(HomeData.self, from: file("home.json"))
    for one in try JSONDecoder().decode(Cases.self, from: file("cases.json")).reminders {
      XCTAssertEqual(Home(data: data, taps: one.taps).reminder(one.kind, at: one.at).rawValue, one.is, one.name)
    }
  }

  func testTheAppsFileIsReadWhole() throws {
    let data = try JSONDecoder().decode(HomeData.self, from: file("home.json"))
    XCTAssertEqual(data.days[0].today.start, "dailygoals://start?template=template-1")
    XCTAssertEqual(data.days[0].today.then, HomeDay.Words(label: "Tomorrow", name: "Pull Day"))
    XCTAssertEqual(data.days[2].today.name, "Rest Day")
    XCTAssertNil(data.days[2].today.start)
    XCTAssertNil(data.days[2].today.grey)
    XCTAssertEqual(data.days[0].week.days.map(\.plate), [.done, .rest, .open, .open, .rest, .open, .rest])
    XCTAssertEqual(data.plates.name(.open, today: true), "day-open-lit.png")
    XCTAssertEqual(try JSONDecoder().decode(HomeData.self, from: JSONEncoder().encode(data)), data)
  }

  func testStepsStandUntilTheyreReadAgainAndGoWithSteps() throws {
    let whole = try file("home.json")
    let data = try JSONDecoder().decode(HomeData.self, from: whole)
    var json = try XCTUnwrap(try JSONSerialization.jsonObject(with: whole) as? [String: Any])
    json["steps"] = nil
    XCTAssertEqual(try Home.taking(JSONSerialization.data(withJSONObject: json), after: data).steps, data.steps)
    XCTAssertNil(try Home.taking(JSONSerialization.data(withJSONObject: json), after: nil).steps)
    json["steps"] = NSNull()
    XCTAssertNil(try Home.taking(JSONSerialization.data(withJSONObject: json), after: data).steps)
  }

  func testAShareOfAGoalStaysWithinIt() {
    XCTAssertEqual(share(70, of: 140), 0.5)
    XCTAssertEqual(share(200, of: 140), 1)
    XCTAssertEqual(share(200, of: 0), 0)
  }
}
