import SwiftUI

/** One set: its numbers on dials, what was done last time, and ✓ to log it. */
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

  var body: some View {
    let at = order[index]
    let exercise = workout.exercises[at.exercise]
    let set = workout.setAt(at)
    let shownIn = exercise.unitIn(unit)
    let fields = exercise.fields()
    let timed = exercise.kind == "duration" && !set.done
    let stopwatch = timed ? workout.stopwatch.flatMap { $0.setId == set.id ? $0 : nil } : nil
    let field = chosen.flatMap { $0.setId == set.id && fields.contains($0.field) ? $0.field : nil } ?? fields[0]

    Page {
      if Session.shared.heart.measured { HeartBand(resting: false) }
      Line(screen.page.nameSize, room: screen.page.wide - 2 * screen.page.pad + 4) { exerciseName(exercise.name, $0) }
        .line(screen.page.nameSize + 4)
        .padding(.top, screen.name)
        .allowsHitTesting(false)
        // Read out first.
        .accessibilitySortPriority(1)
      About(set: set, exercise: exercise, at: at, unit: shownIn)
        .padding(.top, screen.about)
      if let stopwatch {
        // The count is in the time's place while it runs, so the crown has nothing to turn.
        Counting(stopwatch: stopwatch, target: set.timeToReach())
      } else {
        Dials(
          set: set.id,
          numbers: fields.map { ($0, set.dial($0, exercise, shownIn)) },
          chosen: field,
          timed: timed,
          unit: shownIn,
          active: active,
          onChoose: { chosen = Choice(setId: set.id, field: $0) },
          onTurn: { turn($0, to: $1, at, shownIn) }
        )
        if timed { play(at) }
      }
      if resting, let endsAt = workout.restEndsAt { RestLeft(endsAt: endsAt, action: onRest) }
      buttons(set, exercise, at, stopwatch)
      PageDots(current: 0)
    }
  }

  /** ‹ ✓ ›, whose touches reach down and out to the edge of the screen. */
  private func buttons(_ set: SetRow, _ exercise: ExerciseRow, _ at: SetAt, _ stopwatch: Stopwatch?) -> some View {
    let page = screen.page
    let half = page.gap / 2
    // From the first button's edge to the screen's.
    let out = (page.wide - page.check - 2 * page.button) / 2 - page.gap
    let down = page.high - page.buttons - page.button - 1
    return HStack(spacing: pt(page.gap)) {
      Button { move(index - 1) } label: {
        Pill(width: page.button, height: page.button) { Sign("chevron.left", page.button * 0.42) }
          .reaching(leading: out, top: 5, trailing: half, bottom: down)
      }
      .disabled(index == 0)
      .opacity(index == 0 ? 0.35 : 1)
      .accessibilityLabel("Previous Set")
      Button { check(set, exercise, at, stopwatch) } label: {
        Pill(width: page.check, height: page.button + 2, color: set.done ? .undo : .main) {
          // While the stopwatch counts, the one way on is to stop it, which checks the set.
          if stopwatch != nil {
            Sign("stop.fill", page.button * 0.44)
          } else if set.done {
            Sign("arrow.uturn.backward", page.button * 0.44)
          } else {
            Sign("checkmark", page.button * 0.5)
          }
        }
        .reaching(leading: half, top: 4, trailing: half, bottom: down)
      }
      .accessibilityLabel(stopwatch != nil ? "Stop" : set.done ? "Undo" : "Done")
      .modifier(PrimaryAction(enabled: active && !set.done))
      Button { move(index + 1) } label: {
        Pill(width: page.button, height: page.button) { Sign("chevron.right", page.button * 0.42) }
          .reaching(leading: half, top: 5, trailing: out, bottom: down)
      }
      .disabled(index == order.count - 1)
      .opacity(index == order.count - 1 ? 0.35 : 1)
      .accessibilityLabel("Next Set")
    }
    .buttonStyle(Pressable())
    .padding(.top, screen.buttons)
  }

  /** Starts the stopwatch, beside the time it counts to. */
  private func play(_ at: SetAt) -> some View {
    let page = screen.page
    return Button {
      Haptics.tap()
      store.edit { $0?.startStopwatch(at, now: millis(Date())) }
    } label: {
      Pill(width: page.playSize, height: page.playSize) { Sign("play.fill", page.playSize * 0.42) }
        .reaching(leading: 7, top: 12, trailing: page.wide - page.play - page.playSize, bottom: 12)
    }
    .buttonStyle(Pressable())
    .accessibilityLabel("Start Stopwatch")
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.leading, screen.play)
    .padding(.top, pt(page.middle - page.playSize / 2))
  }

  /** Turns one of the set's numbers to a place on its dial. From the store itself: what's drawn may be a moment behind a quick hand. */
  private func turn(_ field: Field, to place: Int, _ at: SetAt, _ unit: String) {
    let now = millis(Date())
    store.edit(atOnce: false) { current in
      guard let workout = current, workout.has(at) else { return current }
      let steps = place + workout.setAt(at).dial(field, workout.exercises[at.exercise], unit).first
      return (0..<abs(steps)).reduce(workout) { turned, _ in turned.turned(at, field, up: steps > 0, unit, now: now) }
    }
  }

  private func move(_ to: Int) {
    Haptics.tap()
    onMove(to)
  }

  private func check(_ set: SetRow, _ exercise: ExerciseRow, _ at: SetAt, _ stopwatch: Stopwatch?) {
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

/** A double tap of the fingers checks the set, from watchOS 11. Undo is never its: that takes a deliberate tap. */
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

/** Which set it is, with a tick once it's done, and last time's result. */
private struct About: View {
  let set: SetRow
  let exercise: ExerciseRow
  let at: SetAt
  let unit: String
  @Environment(\.theme) private var theme

  var body: some View {
    let small = screen.page.small
    let label = exercise.setLabel(at.set)
    let mark = set.done
      ? Text("\(Image(systemName: "checkmark").symbolRenderingMode(.monochrome)) \(label)").foregroundStyle(theme.text)
      : Text(label).foregroundStyle(Color.dim)
    Group {
      if let past = set.previous {
        let values = formatValues(past.weightKg, past.reps, past.seconds, unit)
        said(Text("\(mark)   \(Text("Last \(values)").foregroundStyle(Color.dim))"))
      } else {
        said(mark)
      }
    }
    .frame(height: pt(small + 3.5))
  }

  /** Set down whole when it's too long, as with `To Failure`. */
  private func said(_ words: Text) -> some View {
    words.type(screen.page.small).lineLimit(1).minimumScaleFactor(0.75).halo()
      .frame(maxWidth: pt(screen.page.wide - 2 * screen.page.pad))
      .fixedSize(horizontal: false, vertical: true)
  }
}

/** The rest left, which a tap goes back to, across from the time. */
private struct RestLeft: View {
  let endsAt: Millis
  let action: () -> Void
  @Environment(\.theme) private var theme

  var body: some View {
    Button(action: action) {
      HStack(spacing: pt(3)) {
        Sign("chevron.left", 13)
        Countdown(endsAt: endsAt) { Text($0).type(16, .semibold) }
      }
      .foregroundStyle(theme.text)
      .line(20)
      .reaching(leading: 14, top: 14, trailing: 20, bottom: 6)
    }
    .buttonStyle(Pressable())
    .accessibilityLabel("Back to the Rest")
    .corner()
  }
}

extension View {
  /** In the corner across from the time, on its line. */
  func corner() -> some View {
    frame(maxWidth: .infinity, alignment: .leading)
      .padding(.leading, screen.pad + pt(2))
      .padding(.top, screen.corner - pt(10))
  }
}

/** The stopwatch, counting up where the set's time was, and in the accent once it's reached that time. */
private struct Counting: View {
  let stopwatch: Stopwatch
  let target: Int?
  @Environment(\.theme) private var theme
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    let size = screen.page.wheel.big * 1.36
    // Behind the always-on display nothing counts.
    TimelineView(.periodic(from: date(stopwatch.startedAt), by: dim ? 60 : 1)) { context in
      let seconds = stopwatch.elapsed(millis(context.date))
      VStack(spacing: 0) {
        Text(formatClock(Int64(seconds))).type(size, spacing: -0.03)
          .foregroundStyle(target.map { seconds >= $0 } == true ? theme.text : .white)
          .line(size)
        if let target {
          Text("of \(formatClock(Int64(target)))").type(screen.page.small)
            .foregroundStyle(Color.dim)
            .line(screen.page.small + 4)
        }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Stopwatch")
      .accessibilityValue("\(seconds) seconds")
    }
    .padding(.top, screen.middle - pt(size * 0.72))
  }
}

/** A workout started on the phone with nothing in it yet. Only the phone can add to it. */
struct EmptyPage: View {
  let workout: Workout

  var body: some View {
    Page {
      if Session.shared.heart.measured { HeartBand(resting: false) }
      VStack(spacing: 0) {
        Line(screen.page.nameSize, room: screen.page.wide - 2 * screen.page.pad) { Text(workout.name).type($0, .semibold, spacing: -0.02) }
          .line(21)
        Elapsed(startedAt: workout.startedAt, size: screen.page.clockSize * 0.86)
        Text("Add exercises on your phone").type(screen.page.small - 1)
          .foregroundStyle(Color.dim)
          .line(18)
      }
      .padding(.top, pt(screen.page.name + 9))
      PageDots(current: 0)
    }
  }
}

/** How long the workout's run. The system counts it, and leaves out the seconds on the always-on display. */
struct Elapsed: View {
  let startedAt: Millis
  let size: Double
  var alignment = TextAlignment.center

  var body: some View {
    // It takes all the width it's given, and stands in it as a paragraph does.
    Text(date(startedAt), style: .timer).type(size, .semibold, spacing: -0.035)
      .multilineTextAlignment(alignment)
      .line(size + 5)
  }
}

/**
 * The workout on the always-on display: the set it's at, in its place on the page. Nothing here counts
 * seconds, and a time that only moved each minute would read as the rest that's left.
 */
struct StillPage: View {
  let workout: Workout
  let at: SetAt?
  let unit: String
  let now: Millis
  let beats: [Beat]

  var body: some View {
    let page = screen.page
    Page {
      if beats.count > 1 { StillHeart(beats: beats) }
      if let at {
        let exercise = workout.exercises[at.exercise]
        let set = workout.setAt(at)
        let shownIn = exercise.unitIn(unit)
        Line(page.nameSize, room: page.wide - 2 * page.pad + 4) {
          exerciseName(exercise.name, $0, ink: .asleep, quiet: .asleepDim, weight: .medium)
        }
        .line(page.nameSize + 4)
        .padding(.top, screen.name)
        Text(workout.glance(at, now: now)).type(page.small)
          .foregroundStyle(Color.asleepDim)
          .line(page.small + 3.5)
          .padding(.top, screen.about)
        StillNumbers(numbers: exercise.fields().map { ($0, set.dial($0, exercise, shownIn)) }, unit: shownIn)
          .accessibilityElement()
          .accessibilityLabel(formatValues(set.weightKg, set.reps, set.seconds, shownIn))
      } else {
        VStack(spacing: 0) {
          Line(page.nameSize, room: page.wide - 2 * page.pad) { Text(workout.name).type($0, spacing: -0.02) }
            .foregroundStyle(Color.asleep)
            .line(page.nameSize + 5)
          Text(formatMinutes(now - workout.startedAt)).type(page.small)
            .foregroundStyle(Color.asleepDim)
            .line(page.small + 5)
        }
        .padding(.top, pt(page.middle - 34))
      }
    }
  }
}
