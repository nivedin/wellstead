import SwiftUI

/**
 * The rest after a checked set, over the set's page until the set is asked for: the time left in a
 * ring that empties, the set that's next, which a tap opens to change while the rest runs on, ±15
 * seconds, and Skip. The heart rate joins it with the workout session.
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

  var body: some View {
    let compact = Screen.compact
    let ring: CGFloat = compact ? 84 : 100
    let total = Double(max(workout.restSeconds ?? 1, 1)) * 1000
    let next = workout.order().indices.contains(page) ? workout.order()[page] : nil

    VStack(spacing: compact ? 2 : 4) {
      // −15 and +15 either side of the time, where the screen is widest.
      HStack(spacing: compact ? 0 : 6) {
        RestButton(title: "−15", label: "15 Seconds Less") { adjust(-15) }
        TimelineView(.periodic(from: ticks(to: endsAt), by: 1)) { context in
          let now = millis(context.date)
          // Drawn a second ahead and eased there over the second, so the ring moves on with the count.
          let left = Double(max(endsAt - now - 1000, 0)) / total
          ZStack {
            Circle().stroke(.quaternary, lineWidth: 6)
            Circle()
              .trim(from: 0, to: min(left, 1))
              .stroke(theme.text, style: StrokeStyle(lineWidth: 6, lineCap: .round))
              .rotationEffect(.degrees(-90))
              .animation(reduceMotion ? nil : .linear(duration: 1), value: left)
            Text(formatClock(secondsLeft(endsAt, now)))
              .font(.system(size: compact ? 32 : 38, weight: .bold, design: .rounded))
              .monospacedDigit()
              .foregroundStyle(theme.text)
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
      if let next, !workout.setAt(next).done {
        let set = workout.setAt(next)
        let exercise = workout.exercises[next.exercise]
        // The values first and on a line of their own, so a long name never cuts them.
        Button(action: onEdit) {
          VStack(spacing: 0) {
            if set.weightKg != nil || set.reps != nil || set.seconds != nil {
              Text(formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)))
                .font(.footnote.weight(.semibold))
                .monospacedDigit()
            }
            Text(exercise.name)
              .font(.caption2)
              .foregroundStyle(.secondary)
          }
          .lineLimit(1)
          .padding(.horizontal, compact ? 8 : 12)
          .frame(maxWidth: .infinity, minHeight: compact ? 36 : 44)
          .contentShape(Rectangle())
        }
        .buttonStyle(Pressable())
      }
      Button {
        Haptics.tap()
        store.edit { $0?.withRest(nil, seconds: nil, now: millis(Date())) }
      } label: {
        Text("Skip")
          .fontWeight(.semibold)
          .frame(width: compact ? 96 : 112, height: compact ? 34 : 38)
          .background(Capsule().fill(.quaternary))
          .frame(height: 44)
          .contentShape(Rectangle())
      }
      .buttonStyle(Pressable())
    }
    .frame(maxHeight: .infinity)
    .dynamicTypeSize(...(compact ? DynamicTypeSize.large : .xLarge))
  }

  private func adjust(_ seconds: Int) {
    Haptics.tap()
    store.edit { $0?.adjustRest(seconds, now: millis(Date())) }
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

/** The time left, as on the rest page and beside the set, counting down to land on zero at the end. */
struct Countdown: View {
  let endsAt: Millis

  var body: some View {
    TimelineView(.periodic(from: ticks(to: endsAt), by: 1)) { context in
      Text(formatClock(secondsLeft(endsAt, millis(context.date))))
    }
  }
}
