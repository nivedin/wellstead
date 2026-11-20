import SwiftUI

/** A wheel on the set's page, and what it holds. */
enum Field: Hashable {
  case weight, reps, seconds

  /** Bodyweight work has a weight once a set carries one: added, or help from a machine. */
  static func of(_ exercise: ExerciseRow) -> [Field] {
    if exercise.kind == "duration" { return [.seconds] }
    if exercise.kind == "weight_reps" || exercise.sets.contains(where: { ($0.weightKg ?? 0) != 0 }) { return [.weight, .reps] }
    return [.reps]
  }
}

private let SECONDS_STEP = 5

/**
 * One set: its exercise, where it falls, a wheel for each value the crown turns, last time's result
 * or the target to try, and ‹ ✓ › to move and check.
 */
struct SetPage: View {
  let store: Store
  let workout: Workout
  let order: [SetAt]
  let index: Int
  let unit: String
  /** Whether this page is the one showing, so the crown is its to turn. */
  let active: Bool
  @Binding var chosen: Choice?
  let onMove: (Int) -> Void

  @Environment(\.theme) private var theme
  @FocusState private var focus: Field?

  var body: some View {
    let at = order[index]
    let exercise = workout.exercises[at.exercise]
    let set = workout.setAt(at)
    let shownIn = exercise.unitIn(unit)
    let fields = Field.of(exercise)
    let field = chosen.flatMap { $0.setId == set.id && fields.contains($0.field) ? $0.field : nil } ?? fields[0]
    let compact = Screen.compact

    VStack(spacing: 0) {
      // Comes down a little before it's cut, so "Bench Press (Barbell)" still says which press.
      Text(exercise.name)
        .font(.headline)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .allowsTightening(true)
        .padding(.horizontal, 12)
      HStack(spacing: 6) {
        Text(exercise.setLabel(at.set))
          .foregroundStyle(.secondary)
        RestLeft(endsAt: workout.restEndsAt)
      }
      .font(.footnote)
      .padding(.bottom, 2)
      HStack(alignment: .bottom, spacing: 8) {
        ForEach(fields, id: \.self) { each in
          Wheel(
            label: label(each, shownIn),
            dial: Dial(each, set: set, exercise: exercise, unit: shownIn),
            selected: each == field,
            width: fields.count == 1 ? 96 : 76,
            height: 62,
            focus: $focus,
            field: each,
            onSelect: { chosen = Choice(setId: set.id, field: each) },
            onStep: { up in adjust(each, up: up, at: at, exercise: exercise, unit: shownIn) }
          )
        }
      }
      Hint(set: set, exercise: exercise, unit: shownIn, at: at, store: store)
      HStack(spacing: compact ? 4 : 6) {
        RoundButton(symbol: "chevron.backward", label: "Previous Set", enabled: index > 0) { move(index - 1) }
        CheckButton(done: set.done, active: active, wide: compact ? 56 : 66) { check(set, at: at) }
        RoundButton(symbol: "chevron.forward", label: "Next Set", enabled: index < order.count - 1) { move(index + 1) }
      }
    }
    .frame(maxHeight: .infinity)
    .dynamicTypeSize(...(compact ? DynamicTypeSize.large : .xLarge))
    // The crown goes to the chosen wheel while this page shows, and to nothing on the other page.
    .onAppear { focus = active ? field : nil }
    .onChange(of: active) { _, now in focus = now ? field : nil }
    .onChange(of: field) { _, now in if active { focus = now } }
    .onChange(of: focus) { _, now in
      // Taken back if something else took it while this page shows.
      guard let now else {
        if active { focus = field }
        return
      }
      if now != field { chosen = Choice(setId: set.id, field: now) }
    }
  }

  private func label(_ field: Field, _ unit: String) -> String {
    switch field {
    case .weight: unit.prefix(1).uppercased() + unit.dropFirst()
    case .reps: "Reps"
    case .seconds: "Sec"
    }
  }

  private func adjust(_ field: Field, up: Bool, at: SetAt, exercise: ExerciseRow, unit: String) {
    let now = millis(Date())
    store.edit(atOnce: false) { current in
      current?.withSet(at, now: now) { set in
        set.with {
          switch field {
          case .weight: $0.weightKg = stepWeight($0.weightKg, exercise.step, up: up, unit)
          case .reps: $0.reps = max(($0.reps ?? 0) + (up ? 1 : -1), 0)
          case .seconds: $0.seconds = max(($0.seconds ?? 0) + (up ? SECONDS_STEP : -SECONDS_STEP), 0)
          }
        }
      }
    }
  }

  private func move(_ to: Int) {
    Haptics.tap()
    onMove(to)
  }

  private func check(_ set: SetRow, at: SetAt) {
    let now = millis(Date())
    if set.done { Haptics.tap() } else { Haptics.success() }
    store.edit { current in set.done ? current?.uncomplete(at, now: now) : current?.complete(at, now: now) }
  }
}

/** What a wheel shows and how it moves, in the display unit. */
struct Dial: Equatable {
  var value: Double?
  var shown: String
  var above: String?
  var below: String

  init(_ field: Field, set: SetRow, exercise: ExerciseRow, unit: String) {
    let step: Double
    let format: (Double) -> String
    switch field {
    case .weight:
      // The wheel turns through sizes; help from a machine keeps its minus.
      let weight = set.weightKg.map { displayWeight($0, unit) }
      let help = (weight ?? 0) < 0
      value = weight.map(abs)
      step = exercise.step
      format = { help ? formatWeight(-$0) : formatNumber($0) }
    case .reps:
      value = set.reps.map(Double.init)
      step = 1
      format = formatNumber
    case .seconds:
      value = set.seconds.map(Double.init)
      step = Double(SECONDS_STEP)
      format = formatNumber
    }
    shown = value.map(format) ?? "–"
    above = value.map { $0 - step }.flatMap { $0 >= 0 ? format($0) : nil }
    below = format((value ?? 0) + step)
  }
}

/** The rest left, while one runs. The rest's own page comes with the full workout. */
private struct RestLeft: View {
  let endsAt: Millis?
  @Environment(\.theme) private var theme

  var body: some View {
    if let endsAt {
      let end = date(endsAt)
      // Drawn now, and again when the rest is over, to go.
      TimelineView(.explicit([Date(), end])) { context in
        if context.date < end {
          Text(timerInterval: context.date...end, countsDown: true)
            .fontWeight(.semibold)
            .monospacedDigit()
            .foregroundStyle(theme.text)
        }
      }
      .fixedSize()
    }
  }
}

/** Last time's result, or the target to try, which a tap fills in. */
private struct Hint: View {
  let set: SetRow
  let exercise: ExerciseRow
  let unit: String
  let at: SetAt
  let store: Store
  @Environment(\.theme) private var theme

  var body: some View {
    let target = exercise.tryFor(set)
    let past = set.previous
    // The line keeps its height with neither, so the buttons below don't move.
    Color.clear.frame(height: Screen.compact ? 16 : 22).overlay {
      if let target {
        Button {
          Haptics.tap()
          let now = millis(Date())
          store.edit { current in
            current?.withSet(at, now: now) { set in
              set.with {
                $0.weightKg = target.weightKg ?? $0.weightKg
                $0.reps = target.reps ?? $0.reps
                $0.seconds = target.seconds ?? $0.seconds
              }
            }
          }
        } label: {
          Text("Try \(formatValues(target.weightKg, target.reps, target.seconds, unit))")
            .foregroundStyle(theme.text)
            .frame(minWidth: 132, maxHeight: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(Pressable())
      } else if let past {
        Text("Last \(formatValues(past.weightKg, past.reps, past.seconds, unit))")
          .foregroundStyle(.secondary)
      }
    }
    .font(.footnote.weight(.semibold))
    .lineLimit(1)
  }
}

/** ‹ and ›: a round button drawn smaller than the 44 points a finger is given. */
private struct RoundButton: View {
  let symbol: String
  let label: String
  let enabled: Bool
  let action: () -> Void

  var body: some View {
    let size: CGFloat = Screen.compact ? 32 : 36
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: 15, weight: .semibold))
        .frame(width: size, height: size)
        .background(Circle().fill(.quaternary))
        .frame(width: 44, height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .disabled(!enabled)
    .opacity(enabled ? 1 : 0.35)
    .accessibilityLabel(label)
  }
}

/**
 * ✓, or undo on a set that's done. The way on, so it's the one in the accent, and the double tap's
 * while its page shows. Undo is never the double tap's: it takes a deliberate tap.
 */
private struct CheckButton: View {
  let done: Bool
  let active: Bool
  let wide: CGFloat
  let action: () -> Void
  @Environment(\.theme) private var theme

  var body: some View {
    let tall: CGFloat = Screen.compact ? 32 : 38
    Button(action: action) {
      Image(systemName: done ? "arrow.uturn.backward" : "checkmark")
        .font(.system(size: 17, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: wide, height: tall)
        .background(Capsule().fill(theme.fill))
        .frame(height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .accessibilityLabel(done ? "Undo" : "Done")
    .modifier(PrimaryAction(enabled: active && !done))
  }
}

/** A double tap of the fingers checks the set, from watchOS 11. */
private struct PrimaryAction: ViewModifier {
  let enabled: Bool

  func body(content: Content) -> some View {
    if #available(watchOS 11.0, *) {
      content.handGestureShortcut(.primaryAction, isEnabled: enabled)
    } else {
      content
    }
  }
}

/** Dims under the finger, at once and briefly: these are pressed many times a workout. */
struct Pressable: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .opacity(configuration.isPressed ? 0.6 : 1)
      .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
  }
}
