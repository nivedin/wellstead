import SwiftUI

/**
 * The rest after a checked set, over the set's page until the set is asked for: the time left, the
 * set that's next, which a tap opens to change while the rest runs on, ±15 seconds, and Skip. While
 * the heart is measured it's behind them; without it there's room for a ring round the time.
 */
struct RestPage: View {
  let store: Store
  let workout: Workout
  /** The set's page under it, as its place in `order()`. */
  let page: Int
  let endsAt: Millis
  let unit: String
  let onEdit: () -> Void

  @Environment(\.theme) private var theme

  var body: some View {
    let order = workout.order()
    let next = order.indices.contains(page) && !workout.setAt(order[page]).done ? order[page] : nil
    let measured = Session.shared.heart.measured
    Page {
      if measured { HeartBand(resting: true) }
      Text("Rest").type(16, .semibold)
        .foregroundStyle(theme.text)
        .line(20)
        .corner()
        .accessibilityHidden(true)
      if measured {
        Left(endsAt: endsAt, size: screen.page.clockSize).padding(.top, screen.clock)
      } else {
        ZStack {
          Ring(endsAt: endsAt, total: workout.restSeconds ?? 1)
          Left(endsAt: endsAt, size: screen.page.ringClock)
        }
        .frame(width: screen.ringSize, height: screen.ringSize)
        .padding(.top, screen.ring)
      }
      if let next {
        Button(action: onEdit) {
          if measured { large(next) } else { small(next) }
        }
        .buttonStyle(Pressable())
        .padding(.top, measured ? screen.next : screen.ringNext)
      }
      buttons
      PageDots(current: 0)
    }
  }

  /** The next set over the heart: its numbers, and under them the exercise in full and where the set falls. */
  private func large(_ at: SetAt) -> some View {
    let exercise = workout.exercises[at.exercise]
    let size = screen.page.small - 0.5
    return VStack(spacing: 0) {
      if let values = values(at, said: true) {
        HStack(spacing: pt(4)) {
          Text(values).type(screen.page.small + 3, .semibold).halo()
          Sign("chevron.right", 10.5).foregroundStyle(Color.faint)
        }
        .line(21)
      }
      Line(size, room: screen.page.wide - 2 * screen.page.pad) { Text("\(exercise.name) · \(exercise.setLabel(at.set))").type($0).foregroundStyle(Color.dim) }
        .halo()
        .line(17)
    }
    .reaching(leading: 10, top: 5, trailing: 10, bottom: 8)
  }

  /** The next set under the ring, on one line. */
  private func small(_ at: SetAt) -> some View {
    let size = screen.page.small
    return HStack(spacing: pt(5)) {
      Text(workout.shortName(workout.exercises[at.exercise])).type(size).foregroundStyle(Color.dim)
      if let values = values(at, said: false) { Text(values).type(size, .semibold).fixedSize() }
      Sign("chevron.right", 9.5).foregroundStyle(Color.faint)
    }
    .frame(maxWidth: pt(screen.page.wide - 2 * screen.page.pad))
    .line(17)
    .reaching(leading: 10, top: 6, trailing: 10, bottom: 7)
  }

  /** `80 × 9`, or `80 kg × 9` when it's `said` in full. Nil for a set with no number yet. */
  private func values(_ at: SetAt, said: Bool) -> String? {
    let set = workout.setAt(at)
    guard set.weightKg != nil || set.reps != nil || set.seconds != nil else { return nil }
    let shownIn = workout.exercises[at.exercise].unitIn(unit)
    let values = formatValues(set.weightKg, set.reps, set.seconds, shownIn)
    return said ? values.replacingOccurrences(of: " × ", with: " \(shownIn) × ") : values
  }

  private var buttons: some View {
    let page = screen.page
    let height = page.button - 2
    let size = screen.page.small - 0.5
    let out = (page.wide - page.check - 2 * height) / 2 - 8
    let down = page.high - page.skip - height
    return HStack(spacing: pt(8)) {
      Button { adjust(-15) } label: {
        Pill(width: height, height: height) { Text("−15").type(size, .semibold) }
          .reaching(leading: out, top: 6, trailing: 4, bottom: down)
      }
      .accessibilityLabel("15 Seconds Less")
      Button(action: skip) {
        Pill(width: page.check, height: height) { Text("Skip").type(size + 1, .semibold) }
          .reaching(leading: 4, top: 6, trailing: 4, bottom: down)
      }
      Button { adjust(15) } label: {
        Pill(width: height, height: height) { Text("+15").type(size, .semibold) }
          .reaching(leading: 4, top: 6, trailing: out, bottom: down)
      }
      .accessibilityLabel("15 Seconds More")
    }
    .buttonStyle(Pressable())
    .padding(.top, screen.skip)
  }

  private func adjust(_ seconds: Int) {
    Haptics.tap()
    store.edit { $0?.adjustRest(seconds, now: millis(Date())) }
  }

  private func skip() {
    Haptics.tap()
    store.edit { $0?.withRest(nil, seconds: nil, now: millis(Date())) }
  }
}

/** The time left, in large type. */
private struct Left: View {
  let endsAt: Millis
  let size: Double

  var body: some View {
    Countdown(endsAt: endsAt) { left in
      Text(left).type(size, spacing: -0.035).minimumScaleFactor(0.7).line(size + 4)
        .accessibilityLabel("Rest")
        .accessibilityValue(left)
    }
  }
}

/** What's left of the rest, round the time from the top. Drawn again each second, and nothing with it. */
private struct Ring: View {
  let endsAt: Millis
  /** The rest's whole seconds. */
  let total: Int
  @Environment(\.theme) private var theme
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    TimelineView(.periodic(from: ticks(to: endsAt), by: dim ? 60 : 1)) { context in
      let left = Double(max(endsAt - millis(context.date), 0)) / (Double(max(total, 1)) * 1000)
      ZStack {
        Circle().stroke(.white.opacity(0.1), lineWidth: pt(4))
        Circle()
          .trim(from: 0, to: min(left, 1))
          .stroke(theme.text, style: StrokeStyle(lineWidth: pt(4), lineCap: .round))
          .rotationEffect(.degrees(-90))
          .opacity(left > 0 ? 1 : 0)
      }
      .padding(pt(2))
    }
    .accessibilityHidden(true)
  }
}

/**
 * The time left, counting down to land on zero at the end. Behind the always-on display, which says
 * only `Rest`, it doesn't count.
 */
struct Countdown<Words: View>: View {
  let endsAt: Millis
  @ViewBuilder let words: (String) -> Words
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    TimelineView(.periodic(from: ticks(to: endsAt), by: dim ? 60 : 1)) { context in
      words(formatClock(secondsLeft(endsAt, millis(context.date))))
    }
  }
}
