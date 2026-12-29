import Foundation

/** Milliseconds since 1970, as the app's JavaScript has every time. */
typealias Millis = Int64

/** A workout under way, as the app tells it to the card on the Lock Screen: `CardPlan` in `src/lib/workout-card.ts`. */
struct CardPlan: Codable, Equatable {
  let workout: String
  let name: String
  let startedAt: Millis
  /** Sets done, and all there are. */
  let done: Int
  let of: Int
  /** The sets still to do, in the order they come, and after them what the card says once they're done. Never empty. */
  let sets: [CardSet]
  let rest: CardRest?
  /** When the first of the sets, a timed one, began. */
  let heldFrom: Millis?
  let look: CardLook
  /** No rest's end is told, one that's begun here neither. */
  var quiet: Bool?
}

struct CardSet: Codable, Hashable {
  /** What its button does: log it there and then, start its count, or open the app. */
  enum Does: String, Codable { case log, hold, open }

  let id: String
  let lift: String
  /** "80 kg × 5", and as the Dynamic Island has room for: "80 × 5". */
  let load: String
  let brief: String
  /** "Set 3 of 4", and on its button "Log Set 3 of 4". */
  let place: String
  let action: String
  let does: Does
  /** The seconds a timed one is held for. */
  let hold: Int
  /** The seconds of rest after it. */
  let rest: Int
  /** The first of an exercise after another's. */
  let fresh: Bool
  /** The body, what the lift trains lit. */
  let picture: Drawn
}

/** A picture the app drew: its file, empty until there is one, and how far down it to start, as a share of its height. */
struct Drawn: Codable, Hashable {
  let name: String
  let from: Double
}

struct CardRest: Codable, Equatable {
  let from: Millis
  let to: Millis
  /** Its end isn't told by the phone, as when the watch is timing it. */
  let quiet: Bool
}

/** The accent's own shades of the hot bar and its light, as "#RRGGBB". */
struct CardLook: Codable, Hashable {
  let accent: String
  let hot: String
  let rim: String
  let inner: String
  let core: String
  let haze: String
  let foot: String
  let glow: String
  let pool: String
}

/** Where the card is in its plan. */
struct CardState: Codable, Equatable {
  enum Phase: String, Codable { case set, held, rest }

  var phase = Phase.set
  /** The set to do, being held, or coming after the rest: its place in the plan's sets. */
  var at = 0
  /** The rest's start and end, or a timed set's and when its time is reached. */
  var from: Millis = 0
  var to: Millis = 0
  var quiet = false
}

/** What was tapped, for the app to write down when it next runs. */
struct CardTap: Codable, Equatable {
  enum Kind: String, Codable { case log, hold, stop, more, skip }

  let id: String
  let workout: String
  /** The set it was tapped for: the one done, or the one a rest comes before. */
  let set: String
  let kind: Kind
  let at: Millis
  /** What a timed set was held for. */
  var seconds: Int?
  /** When the rest it began or moved ends, or a timed set's time is reached. */
  var to: Millis?
}

/** How much longer "+15" makes a rest. */
let restStep: Millis = 15_000

extension CardPlan {
  /** Where the card starts. */
  func opening(at now: Millis) -> CardState {
    if let heldFrom, let first = sets.first {
      return CardState(phase: .held, at: 0, from: heldFrom, to: heldFrom + Millis(first.hold) * 1000)
    }
    if let rest, rest.to > now {
      return CardState(phase: .rest, at: 0, from: rest.from, to: rest.to, quiet: rest.quiet)
    }
    return CardState()
  }

  /**
   * What a tap comes to: where the card goes, and what the app is to write down. Null when it was meant for what the card
   * has since moved on from, as the second of two quick taps is.
   */
  func tapped(_ kind: CardTap.Kind, set: String, in state: CardState, at now: Millis, id: String) -> (state: CardState, tap: CardTap)? {
    guard sets.indices.contains(state.at), sets[state.at].id == set else { return nil }
    var tap = CardTap(id: id, workout: workout, set: set, kind: kind, at: now)
    var next = state

    // Once a rest is over the card shows its set with no word from the app, so it can be logged or begun from there too. It
    // lies under the rest until then, with its button, and the rest's lie under it after: neither is to be hit unseen.
    let over = state.phase == .rest && now >= state.to

    switch (kind, state.phase) {
    case (.log, .set),
         (.log, .rest) where over:
      guard sets[state.at].does == .log else { return nil }
      return (after(state, at: now, tap: &tap), tap)

    case (.hold, .set),
         (.hold, .rest) where over:
      guard sets[state.at].does == .hold else { return nil }
      next = CardState(phase: .held, at: state.at, from: now, to: now + Millis(sets[state.at].hold) * 1000)
      if next.to > now { tap.to = next.to }

    case (.stop, .held):
      let seconds = Int((now - state.from) / 1000)
      // Under a second is a slip, and it goes on counting.
      guard seconds >= 1 else { return nil }
      tap.seconds = seconds
      return (after(state, at: now, tap: &tap), tap)

    // A moment late is still meant.
    case (.more, .rest) where now < state.to + 1500:
      next.to = max(state.to, now) + restStep
      next.quiet = false
      tap.to = next.to

    case (.skip, .rest):
      next = CardState(phase: .set, at: state.at)

    default:
      return nil
    }
    return (next, tap)
  }

  /** The set done: its rest, or straight on to the next. */
  private func after(_ state: CardState, at now: Millis, tap: inout CardTap) -> CardState {
    let rest = Millis(sets[state.at].rest) * 1000
    guard rest > 0, state.at + 1 < sets.count else { return CardState(phase: .set, at: min(state.at + 1, sets.count - 1)) }
    tap.to = now + rest
    return CardState(phase: .rest, at: state.at + 1, from: now, to: now + rest)
  }

  /** Whether its time is up, which the phone has told of. */
  func over(_ state: CardState, at now: Millis) -> Bool { state.phase != .set && state.to <= now }

  /** What the phone says once a time is up, with the app shut or behind another. */
  func alert(in state: CardState, at now: Millis) -> CardAlert? {
    guard sets.indices.contains(state.at), state.to > now, !state.quiet else { return nil }
    let set = sets[state.at]
    switch state.phase {
    case .set: return nil
    case .rest where quiet == true: return nil
    case .rest: return CardAlert(id: CardAlert.restOver, title: "Rest over", body: [set.lift, set.load].filter { !$0.isEmpty }.joined(separator: " · "), picture: set.picture, at: state.to)
    case .held: return CardAlert(id: CardAlert.held, title: set.lift, body: set.load, picture: set.picture, at: state.to)
    }
  }
}

struct CardAlert: Equatable {
  /** One name each, so the next takes the place of the last. */
  static let restOver = "rest-over"
  static let held = "stopwatch-reached"
  static let all = [restOver, held]

  let id: String
  let title: String
  let body: String
  let picture: Drawn
  let at: Millis
}

/** All the card knows, kept as one file: it's read again when a tap starts the app anew. */
struct CardMemory: Codable, Equatable {
  var plan: CardPlan
  var state: CardState
  /** Tapped, and not yet written down by the app. */
  var taps: [CardTap] = []
  /** When iOS was asked to show it. Swiped away since, it stays away for this workout. */
  var askedAt: Millis?

  /**
   * Takes in what the app says now, unless something's been tapped that it hasn't heard of: that would put the card back.
   * `written` are the taps it has written down, and `seen` is whether the app is in front. False when it's left as it was.
   */
  mutating func take(_ plan: CardPlan, written: [String], seen: Bool, at now: Millis) -> Bool {
    taps.removeAll { written.contains($0.id) }
    guard !taps.contains(where: { $0.workout == plan.workout }) else { return false }
    if plan.workout != self.plan.workout { askedAt = nil }
    taps = []
    let before = state, set = self.plan.sets[state.at].id
    self.plan = plan
    state = plan.opening(at: now)
    // The app may end a rest itself as it runs out. Until that's seen, or the workout goes on, the card says it's over.
    if !seen, state.phase == .set, before.phase == .rest, before.to <= now, plan.sets[0].id == set {
      state = before
      state.at = 0
    }
    return true
  }

  mutating func tap(_ kind: CardTap.Kind, set: String, at now: Millis, id: String) -> Bool {
    guard let (next, tap) = plan.tapped(kind, set: set, in: state, at: now, id: id) else { return false }
    state = next
    taps.append(tap)
    return true
  }
}
