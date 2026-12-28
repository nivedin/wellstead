import ActivityKit
import AppIntents
import Foundation

/** The workout on the Lock Screen and in the Dynamic Island. */
struct WorkoutCard: ActivityAttributes {
  /** What it shows now. The sets after this one stay in the app's own file, as iOS allows an activity only 4 KB. */
  struct ContentState: Codable, Hashable {
    let phase: CardState.Phase
    let name: String
    let startedAt: Millis
    let done: Int
    let of: Int
    let set: CardSet
    let from: Millis
    let to: Millis
    let look: CardLook

    init(_ plan: CardPlan, _ state: CardState) {
      phase = state.phase
      name = plan.name
      startedAt = plan.startedAt
      done = plan.done + state.at
      of = plan.of
      set = plan.sets[state.at]
      from = state.from
      to = state.to
      look = plan.look
    }
  }

  let workout: String
}

/**
 * A tap on the card. iOS runs it in the app's process and never opens the app: it starts the app for it if it has to,
 * with none of its JavaScript, which only comes with a window.
 */
struct CardTapIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Workout"
  static let isDiscoverable = false

  @Parameter(title: "Tap") var kind: String
  @Parameter(title: "Set") var set: String

  init() {}

  init(_ kind: CardTap.Kind, _ set: CardSet) {
    self.kind = kind.rawValue
    self.set = set.id
  }

  func perform() async throws -> some IntentResult {
    if let kind = CardTap.Kind(rawValue: kind) { await CardKeeper.shared.tap(kind, set: set) }
    return .result()
  }
}
