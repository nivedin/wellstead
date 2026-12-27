import SwiftUI

/**
 * The rest after a checked set, over the set's page until the set is asked for: the time left, the
 * set that's next, which a tap opens to change while the rest runs on, ±15 seconds, and Skip. While
 * the workout session measures heart rate, the heart's card joins them (W2), and the time stands on
 * its own over it, as the ring leaves no room; otherwise it's in a ring that empties, ±15 beside it.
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
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    let order = workout.order()
    let next = order.indices.contains(page) && !workout.setAt(order[page]).done ? order[page] : nil
    Group {
      if Session.shared.heart.measured {
        measured(next)
      } else {
        ringed(next)
      }
    }
    .frame(maxHeight: .infinity)
    .dynamicTypeSize(...(Screen.compact ? DynamicTypeSize.large : .xLarge))
  }

  /** W2, and W3 on the dimmed screen: the time, the next set, the heart's card, then −15, Skip, +15. */
  private func measured(_ next: SetAt?) -> some View {
    let compact = Screen.compact
    return VStack(spacing: compact ? 2 : 4) {
      Countdown(endsAt: endsAt)
        .font(.system(size: compact ? 36 : 42, weight: .semibold, design: .rounded))
        .monospacedDigit()
        .foregroundStyle(theme.text.opacity(dim ? 0.6 : 1))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .accessibilityLabel("Rest")
      if let next {
        Button(action: onEdit) {
          NextSet(workout: workout, at: next, unit: unit, oneLine: true)
            .padding(.horizontal, compact ? 8 : 10)
            .frame(maxWidth: .infinity, minHeight: compact ? 20 : 24)
            .contentShape(Rectangle())
        }
        .buttonStyle(Pressable())
      }
      HeartReading(heart: Session.shared.heart) { live in
        HeartCard(heart: live, compact: compact, dim: dim)
      }
      .padding(.horizontal, compact ? 8 : 10)
      HStack(spacing: compact ? 6 : 7) {
        RestPill(title: "−15", label: "15 Seconds Less", fill: Color.white.opacity(0.16), width: compact ? 44 : 52) { adjust(-15) }
        RestPill(title: "Skip", label: "Skip", fill: theme.fill, width: compact ? 62 : 70) { skip() }
        RestPill(title: "+15", label: "15 Seconds More", fill: Color.white.opacity(0.16), width: compact ? 44 : 52) { adjust(15) }
      }
      .padding(.top, compact ? 2 : 4)
    }
  }

  /** Without a session: the time left in a ring, ±15 either side of it where the screen is widest. */
  private func ringed(_ next: SetAt?) -> some View {
    let compact = Screen.compact
    let ring: CGFloat = compact ? 84 : 100
    let total = Double(max(workout.restSeconds ?? 1, 1)) * 1000
    return VStack(spacing: compact ? 2 : 4) {
      HStack(spacing: compact ? 0 : 6) {
        RestButton(title: "−15", label: "15 Seconds Less") { adjust(-15) }
        TimelineView(.periodic(from: ticks(to: endsAt), by: 1)) { context in
          let now = millis(context.date)
          // Drawn a second ahead and eased there over the second, so the ring moves on with the count.
          let left = Double(max(endsAt - now - 1000, 0)) / total
          ZStack {
            Circle().stroke(.quaternary, lineWidth: 6)
            if !dim {
              Circle()
                .trim(from: 0, to: min(left, 1))
                .stroke(theme.text, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(reduceMotion ? nil : .linear(duration: 1), value: left)
            }
            // Nothing counts seconds on the dimmed screen, which is redrawn about once a minute.
            Text(dim ? "Rest" : formatClock(secondsLeft(endsAt, now)))
              .font(.system(size: dim ? 22 : compact ? 32 : 38, weight: .bold, design: .rounded))
              .monospacedDigit()
              .foregroundStyle(theme.text.opacity(dim ? 0.6 : 1))
              .lineLimit(1)
              .minimumScaleFactor(0.7)
              .padding(.horizontal, 6)
          }
          .frame(width: ring, height: ring)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Rest")
        RestButton(title: "+15", label: "15 Seconds More") { adjust(15) }
      }
      if let next {
        // The values first and on a line of their own, so a long name never cuts them.
        Button(action: onEdit) {
          NextSet(workout: workout, at: next, unit: unit, oneLine: false)
            .padding(.horizontal, compact ? 8 : 12)
            .frame(maxWidth: .infinity, minHeight: compact ? 36 : 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(Pressable())
      }
      Button(action: skip) {
        Text("Skip")
          .fontWeight(.semibold)
          .frame(width: compact ? 96 : 112, height: compact ? 34 : 38)
          .background(Capsule().fill(.quaternary))
          .frame(height: 44)
          .contentShape(Rectangle())
      }
      .buttonStyle(Pressable())
    }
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

/**
 * The set after the rest: its values, which a long name never cuts, and the exercise. On two lines
 * beside the ring; on one, the values first, over the heart's card.
 */
private struct NextSet: View {
  let workout: Workout
  let at: SetAt
  let unit: String
  let oneLine: Bool

  var body: some View {
    let set = workout.setAt(at)
    let exercise = workout.exercises[at.exercise]
    let values = set.weightKg != nil || set.reps != nil || set.seconds != nil
      ? formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit))
      : nil
    if oneLine {
      HStack(spacing: 4) {
        if let values {
          Text(values)
            .font(.footnote.weight(.semibold))
            .monospacedDigit()
            .fixedSize()
        }
        Marquee(text: exercise.name, alignment: values == nil ? .center : .leading)
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
      .fixedSize(horizontal: false, vertical: true)
    } else {
      VStack(spacing: 0) {
        if let values {
          Text(values)
            .font(.footnote.weight(.semibold))
            .monospacedDigit()
            .lineLimit(1)
        }
        Marquee(text: exercise.name, alignment: .center)
          .font(.caption2)
          .foregroundStyle(.secondary)
      }
    }
  }
}

/** −15, Skip or +15 in a row under the heart's card: drawn smaller than 44 points tall, and touched at 44. */
private struct RestPill: View {
  let title: String
  let label: String
  let fill: Color
  let width: CGFloat
  let action: () -> Void
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    let compact = Screen.compact
    Button(action: action) {
      Text(title)
        .font(.system(size: compact ? 14 : 15, weight: .semibold, design: .rounded))
        .monospacedDigit()
        .foregroundStyle(.white.opacity(dim ? 0.4 : 1))
        .frame(width: width, height: compact ? 32 : 36)
        .background(Capsule().fill(dim ? Color.clear : fill))
        .overlay(Capsule().strokeBorder(.white.opacity(dim ? 0.18 : 0), lineWidth: 1))
        .frame(height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .accessibilityLabel(label)
  }
}

/** −15 or +15, round beside the ring: drawn smaller than 44 points on 41 mm, and touched at 44. */
private struct RestButton: View {
  let title: String
  let label: String
  let action: () -> Void

  var body: some View {
    let size: CGFloat = Screen.compact ? 40 : 44
    Button(action: action) {
      Text(title)
        .font(.system(.footnote, design: .rounded).weight(.semibold))
        .monospacedDigit()
        .minimumScaleFactor(0.8)
        .frame(width: size, height: size)
        .background(Circle().fill(.quaternary))
        .frame(width: 44, height: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(Pressable())
    .accessibilityLabel(label)
  }
}

/**
 * The time left, as on the rest page and beside the set, counting down to land on zero at the end.
 * The dimmed screen is redrawn about once a minute, so there it says `Rest` instead.
 */
struct Countdown: View {
  let endsAt: Millis
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    if dim {
      Text("Rest")
    } else {
      TimelineView(.periodic(from: ticks(to: endsAt), by: 1)) { context in
        Text(formatClock(secondsLeft(endsAt, millis(context.date))))
      }
    }
  }
}
