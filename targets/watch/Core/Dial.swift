import Foundation

// The dials a set's numbers are turned on: numbers round a wheel, one of them in front under a soft
// band, as the iPhone's alarm has. What they hold and where each number is, but none of the drawing.
// One for one with the Wear app's `Dial.kt`, and both answer `logic-cases.json`.

/** One turn of a timed set's dial. */
let SECONDS_STEP = 5

/** Which of a set's numbers a dial turns. */
enum Field: Hashable {
  case weight, reps, seconds
}

extension ExerciseRow {
  /** Bodyweight work has a weight once a set carries one: added, or help from a machine. */
  func fields() -> [Field] {
    if kind == "duration" { return [.seconds] }
    if kind == "weight_reps" || sets.contains(where: { ($0.weightKg ?? 0) != 0 }) { return [.weight, .reps] }
    return [.reps]
  }
}

/**
 * What a dial holds: the number in front, and how far it is to the next. A weight is its size in the
 * unit it's shown in, and `help` from a machine is said with a minus. Nil is a set with no number yet.
 */
struct Dial: Equatable {
  var value: Double?
  var step: Double
  var help = false

  /** What's written `places` on from the front, or nil past its end: nothing is below zero, or comes before a "–". */
  func at(_ places: Int) -> String? {
    if value == nil && places <= 0 { return places == 0 ? "–" : nil }
    let size = (value ?? 0) + Double(places) * step
    // The last turn back stops at zero, however little is left of it.
    if size <= -step { return nil }
    let shown = (max(size, 0) * 100).rounded(.toNearestOrEven) / 100
    return help ? formatWeight(-shown) : formatNumber(shown)
  }

  /** How many places back its first number is, which is zero, or the "–" it's at. */
  var first: Int { value.map { -Int(($0 / step - 1e-6).rounded(.up)) } ?? 0 }

  /** How many places on `next`, on a dial like it, is from the front of this one. */
  func places(to next: Dial) -> Double { ((next.value ?? 0) - (value ?? 0)) / next.step }
}

extension SetRow {
  /** What a set holds on one of its dials, `unit` being what its weight is shown in. */
  func dial(_ field: Field, _ exercise: ExerciseRow, _ unit: String) -> Dial {
    switch field {
    case .weight:
      let shown = weightKg.map { displayWeight($0, unit) }
      return Dial(value: shown.map(abs), step: exercise.step, help: (shown ?? 0) < 0)
    case .reps: return Dial(value: reps.map(Double.init), step: 1)
    case .seconds: return Dial(value: seconds.map(Double.init), step: Double(SECONDS_STEP))
    }
  }
}

extension Workout {
  /** The workout with one of a set's dials turned by one, `unit` being what its weight is shown in. */
  func turned(_ at: SetAt, _ field: Field, up: Bool, _ unit: String, now: Millis) -> Workout {
    let by = up ? 1 : -1
    return withSet(at, now: now) { set in
      set.with {
        switch field {
        case .weight: $0.weightKg = stepWeight($0.weightKg, exercises[at.exercise].step, up: up, unit)
        case .reps: $0.reps = max(($0.reps ?? 0) + by, 0)
        case .seconds: $0.seconds = max(($0.seconds ?? 0) + by * SECONDS_STEP, 0)
        }
      }
    }
  }
}

/**
 * The wheel the numbers are on, seen from the front: its `radius`, the `degrees` from one number to
 * the next, and how large the number in front is and one beside it.
 */
struct Wheel: Equatable {
  var radius: Double
  var degrees: Double
  var big: Double
  var near: Double

  /** A number in front, which comes down in size when it's as long as 102.25. */
  func large(_ letters: Int) -> Double {
    big * (letters < 5 ? 1 : letters == 5 ? 0.84 : letters == 6 ? 0.7 : 0.6)
  }

  /** Where a number so many letters long is and how it looks, `places` on from the front. Nil once it's out of sight. */
  func place(_ places: Double, _ letters: Int) -> Placed? {
    let turned = places * degrees
    if abs(turned) > OUT_OF_SIGHT { return nil }
    let facing = cos(turned * .pi / 180)
    let front = pow(max(0, 1 - abs(places)), 1.35)
    let large = large(letters)
    return Placed(
      // A smaller number in front stands on the same line as a full-size one.
      down: radius * sin(turned * .pi / 180) + (big - large) * HALF_DIGIT * front,
      size: near + (large - near) * front,
      wide: 0.9 + 0.1 * facing,
      tall: facing,
      light: 0.56 * pow(max(0, (facing - 0.42) / 0.58), 1.1)
    )
  }
}

/** A number on a wheel: how far below the front its middle is, how large, how it's narrowed and flattened by turning away, and how light it is outside the band. */
struct Placed: Equatable {
  var down: Double
  var size: Double
  var wide: Double
  var tall: Double
  var light: Double
}

/** Past this the numbers turn away faster than they move, and run into what's above and below. */
private let OUT_OF_SIGHT = 65.0

/** Half a digit's height, in its type's size. */
let HALF_DIGIT = 0.355

/** Where a dial held `at` a place between two numbers is drawn: it leans to the nearer, so each is felt to click. */
func lean(_ at: Double) -> Double { at - sin(2 * .pi * at) * 0.1 }
