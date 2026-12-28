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
 * One set: its exercise, where it falls and the rest left, a wheel for each value the crown turns
 * (or a stopwatch on a timed set), last time's result or the target to try, and ‹ ✓ › to move and check.
 */
struct SetPage: View {
  let store: Store
  let workout: Workout
  let order: [SetAt]
  let index: Int
  let unit: String
  /** Whether this page is the one showing, so the crown is its to turn. */
  let active: Bool
  /** Whether a rest runs, which this set was opened over. */
  let resting: Bool
  @Binding var chosen: Choice?
  let onMove: (Int) -> Void
  /** Back to the rest. */
  let onRest: () -> Void

  @Environment(\.theme) private var theme
  @Environment(\.isLuminanceReduced) private var dim
  @FocusState private var focus: Field?

  var body: some View {
    let at = order[index]
    let exercise = workout.exercises[at.exercise]
    let set = workout.setAt(at)
    let shownIn = exercise.unitIn(unit)
    let fields = Field.of(exercise)
    let timed = exercise.kind == "duration" && !set.done
    let stopwatch = timed ? workout.stopwatch.flatMap { $0.setId == set.id ? $0 : nil } : nil
    // While the stopwatch counts, there's no wheel for the crown.
    let field = stopwatch != nil ? nil : (chosen.flatMap { $0.setId == set.id && fields.contains($0.field) ? $0.field : nil } ?? fields[0])
    let compact = Screen.compact

    VStack(spacing: 0) {
      // Slides when it doesn't fit, so "Bench Press (Barbell)" still says which press.
      Marquee(text: exercise.name, alignment: .center)
        .font(.headline)
        .padding(.horizontal, 12)
      HStack(spacing: 6) {
        Text(exercise.setLabel(at.set))
          .foregroundStyle(.secondary)
        if resting, let endsAt = workout.restEndsAt {
          RestLeft(endsAt: endsAt, action: onRest)
        }
        HeartReading(heart: Session.shared.heart) { live in
          // On a small watch beside a rest, the BPM alone.
          HeartPill(heart: live, compact: compact, line: !(compact && resting), dim: dim)
        }
      }
      .font(.footnote)
      .padding(.bottom, 2)
      HStack(alignment: .bottom, spacing: 8) {
        if let stopwatch {
          Counting(stopwatch: stopwatch, target: set.timeToReach(), height: 62)
        } else {
          ForEach(fields, id: \.self) { each in
            Wheel(
              label: label(each, shownIn),
              dial: Dial(each, set: set, exercise: exercise, unit: shownIn),
              selected: each == field,
              width: fields.count == 1 && !timed ? 96 : 76,
              height: 62,
              focus: $focus,
              field: each,
              onSelect: { chosen = Choice(setId: set.id, field: each) },
              onStep: { up in adjust(each, up: up, at: at, exercise: exercise, unit: shownIn) }
            )
          }
          if timed {
            PlayButton(height: 62) {
              Haptics.tap()
              store.edit { $0?.startStopwatch(at, now: millis(Date())) }
            }
          }
        }
      }
      Hint(set: set, exercise: exercise, unit: shownIn, at: at, store: store)
      HStack(spacing: compact ? 4 : 6) {
        RoundButton(symbol: "chevron.backward", label: "Previous Set", enabled: index > 0) { move(index - 1) }
        CheckButton(state: stopwatch != nil ? .stop : set.done ? .undo : .check, active: active, wide: compact ? 56 : 66) {
          check(set, of: exercise, at: at, stopwatch: stopwatch)
        }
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

  private func check(_ set: SetRow, of exercise: ExerciseRow, at: SetAt, stopwatch: Stopwatch?) {
    let now = millis(Date())
    if !set.done, stopwatch == nil, !exercise.canCheck(set) {
      // Nothing to log yet: the crown goes to what's missing.
      Haptics.warning()
      chosen = Choice(setId: set.id, field: exercise.kind == "duration" ? .seconds : .reps)
      return
    }
    // Stopped before its first second, the stopwatch goes and the set isn't checked.
    let checks = !set.done && stopwatch?.elapsed(now) != 0
    if checks { Haptics.success() } else { Haptics.tap() }
    store.edit { current in
      if stopwatch != nil { return current?.stopStopwatch(now: now) }
      return set.done ? current?.uncomplete(at, now: now) : current?.complete(at, now: now)
    }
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

/** The rest left, while one runs, which a tap goes back to. The name above and the labels below take no touches. */
private struct RestLeft: View {
  let endsAt: Millis
  let action: () -> Void
  @Environment(\.theme) private var theme

  var body: some View {
    Button(action: action) {
      Countdown(endsAt: endsAt)
        .fontWeight(.semibold)
        .monospacedDigit()
        .foregroundStyle(theme.text)
        .padding(.horizontal, 7)
        .background(Capsule().fill(.quaternary))
        .fixedSize()
        // Touched beyond what's drawn, up into the name, which takes no touches.
        .padding(.vertical, 10)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
        .padding(.vertical, -10)
        .padding(.horizontal, -6)
    }
    .buttonStyle(Pressable())
    .accessibilityLabel("Rest")
  }
}

/** Starts the stopwatch. As big as the wheel beside it, for a hand about to be busy. */
private struct PlayButton: View {
  let height: CGFloat
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: "play.fill")
        .font(.system(size: 24))
        .foregroundStyle(.white)
        .frame(width: 76, height: height)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(.quaternary))
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .accessibilityLabel("Start Stopwatch")
  }
}

/**
 * The stopwatch, counting up where the set's time was, and in the accent once it's reached that time.
 * A readout, not a wheel: no outline, as the crown has nothing to turn.
 */
private struct Counting: View {
  let stopwatch: Stopwatch
  let target: Int?
  let height: CGFloat
  @Environment(\.theme) private var theme
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    TimelineView(.periodic(from: date(stopwatch.startedAt), by: 1)) { context in
      let seconds = stopwatch.elapsed(millis(context.date))
      // The dimmed screen is redrawn about once a minute, so nothing there counts seconds.
      let counting = dim ? "Timing" : formatClock(Int64(seconds))
      VStack(spacing: 1) {
        // The wheel's label line, kept empty so nothing moves when the count starts.
        Text("Sec")
          .font(.footnote.weight(.semibold))
          .hidden()
        Text(counting)
          .font(.system(size: dim ? 22 : 34, weight: .bold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(target.map { seconds >= $0 } == true ? theme.text : .white)
          .frame(width: 160, height: height)
          .background(shape.fill(.quaternary))
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Stopwatch")
      .accessibilityValue("\(seconds) seconds")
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
 * ✓, undo on a set that's done, or stop while the stopwatch counts, which checks the set. The way
 * on, so it's the one in the accent, and the double tap's while its page shows. Undo is never the
 * double tap's: it takes a deliberate tap.
 */
private struct CheckButton: View {
  enum State { case check, undo, stop }

  let state: State
  let active: Bool
  let wide: CGFloat
  let action: () -> Void
  @Environment(\.theme) private var theme

  var body: some View {
    let tall: CGFloat = Screen.compact ? 32 : 38
    Button(action: action) {
      Image(systemName: state == .stop ? "stop.fill" : state == .undo ? "arrow.uturn.backward" : "checkmark")
        .font(.system(size: 17, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: wide, height: tall)
        .background(Capsule().fill(theme.fill))
        .frame(height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .accessibilityLabel(state == .stop ? "Stop" : state == .undo ? "Undo" : "Done")
    .modifier(PrimaryAction(enabled: active && state != .undo))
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
