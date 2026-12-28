import Foundation

/** What the widgets show, as the app tells it: `WidgetData` in `src/lib/widget-data.ts`. */
struct HomeData: Codable, Equatable {
  /** One for each day from the one it was written on. */
  let days: [HomeDay]
  /** Of the first of those days, as is `water`. */
  let protein: Protein
  let water: Water
  /** Null with steps off, and left out until they've been read. */
  var steps: Steps?
  let looks: Looks
  let figure: Figure
  let plates: Plates

  struct Protein: Codable, Equatable { let goal, grams, usual: Int }
  /** In the unit it's shown in. */
  struct Water: Codable, Equatable {
    let goal, amount, glass: Int
    let unit: String
  }
  /** Each day's of the week that began at `start`, as read on the day `on`. */
  struct Steps: Codable, Equatable {
    let start: Millis
    let days: [Int]
    let on: Millis
    let goal: Int
  }
  struct Looks: Codable, Equatable { let dark, light: Look }
  /** The accent's own shades, as "#RRGGBB". */
  struct Look: Codable, Equatable { let accent, hot, pool: String }
  /** Someone standing, plain and lit. */
  struct Figure: Codable, Equatable { let plain, lit: String }
  struct Plates: Codable, Equatable {
    let done, open, rest: String
    let today: Lit
    struct Lit: Codable, Equatable { let done, open, rest: String }

    func name(_ plate: HomeDay.Plate, today lit: Bool) -> String {
      switch plate {
      case .done: lit ? today.done : done
      case .open: lit ? today.open : open
      case .rest: lit ? today.rest : rest
      }
    }
  }
}

struct HomeDay: Codable, Equatable {
  enum Plate: String, Codable { case done, open, rest }
  struct Words: Codable, Equatable { let label, name: String }
  struct Lift: Codable, Equatable { let name, load: String }

  struct Today: Codable, Equatable {
    struct Done: Codable, Equatable { let name, took: String }
    /** When it's for, "Today", and with how long it took last time: "Today · 46 min". */
    let when, label, name: String
    let line: String?
    /** What's been done today. */
    let done: Done?
    /** What Start opens: only on the day's own workout. */
    let start: String?
    let then: Words?
    /** Each lift and what it asks: on a rest day, the next workout's. */
    let lifts: [Lift]
    let picture: Drawn
    let grey: Drawn?
  }

  struct Week: Codable, Equatable {
    struct Day: Codable, Equatable {
      let plate: Plate
      let faint: Bool
      let name: String
    }
    let start: Millis
    /** Days trained, and planned: 0 without a plan. */
    let count, of: Int
    /** Monday first. */
    let days: [Day]
    let today: Int
    /** The next to train on this week, or -1. */
    let next: Int
    let picture: Drawn
  }

  struct Streak: Codable, Equatable {
    let number: Int
    let unit, line: String
    let whole: Bool
    let picture: Drawn
  }

  let day: Millis
  let today: Today
  let week: Week
  let streak: Streak
}

/** Some protein or water logged on a widget, for the app to write down when it next runs: `WidgetTap` there. */
struct HomeTap: Codable, Equatable {
  enum Kind: String, Codable { case protein, water }
  let id: String
  let kind: Kind
  let amount: Int
  let at: Millis
}

/** What a widget draws: what the app last said, and what's been logged on a widget since. */
struct Home: Equatable {
  let data: HomeData
  var taps: [HomeTap] = []

  /** As the app has it now. Steps it leaves out aren't read yet, so the last there were stand. */
  static func taking(_ json: Data, after last: HomeData?) throws -> HomeData {
    struct Known: Decodable {
      let steps: Bool
      enum CodingKeys: CodingKey { case steps }
      init(from decoder: Decoder) throws { steps = try decoder.container(keyedBy: CodingKeys.self).contains(.steps) }
    }
    var data = try JSONDecoder().decode(HomeData.self, from: json)
    if !(try JSONDecoder().decode(Known.self, from: json).steps) { data.steps = last?.steps }
    return data
  }

  /** The day it is, or nothing once the app has been shut past the last it told of. */
  func day(at now: Millis) -> HomeDay? {
    guard let day = data.days.last(where: { $0.day <= now }), now - day.day < 25 * 3_600_000 else { return nil }
    return day
  }

  /** What there's been of either that day: a new one starts at nothing, and what's been logged since counts. */
  func amount(_ kind: HomeTap.Kind, at now: Millis) -> Int {
    guard let day = day(at: now) else { return 0 }
    let written = day.day == data.days.first?.day ? (kind == .protein ? data.protein.grams : data.water.amount) : 0
    return taps.filter { $0.kind == kind && $0.at >= day.day && $0.at <= now }.reduce(written) { $0 + $1.amount }
  }

  /** It comes as it was set, not at all, or without the amount it tells of, which is an old one. */
  enum Reminder: String { case asSet, off, outdated }

  /** What becomes of a reminder the app set for `at`, by what's been logged on a widget since. */
  func reminder(_ kind: HomeTap.Kind, at due: Millis) -> Reminder {
    guard let day = day(at: due), let last = taps.last(where: { $0.kind == kind && $0.at >= day.day && $0.at <= due }) else { return .asSet }
    let early = kind == .water && due - last.at < 2 * 3_600_000
    return early || amount(kind, at: due) >= (kind == .protein ? data.protein.goal : data.water.goal) ? .off : .outdated
  }

  /** The steps to show for that day's week, and how many there've been on it: null until they've been read on it. */
  func steps(at now: Millis) -> (days: [Int], today: Int?)? {
    guard let steps = data.steps, let day = day(at: now) else { return nil }
    let days = steps.start == day.week.start ? steps.days : []
    let index = day.week.today
    return (days, steps.on == day.day && days.indices.contains(index) ? days[index] : nil)
  }
}

/** How much of a goal there's been, 0 to 1. */
func share(_ amount: Int, of goal: Int) -> Double { goal > 0 ? min(1, Double(amount) / Double(goal)) : 0 }
