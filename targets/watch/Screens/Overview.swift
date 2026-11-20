import SwiftUI

/**
 * The workout's second page: its name and clock, its exercises, each with a ring for how far along
 * it is, which a tap opens at its first set left, and the two ways out of it, each asked about once
 * on the button itself.
 */
struct Overview: View {
  let store: Store
  let workout: Workout
  /** Whether this page is the one on screen. */
  let shown: Bool
  /** Asked for when the last set is checked, and taken back here once scrolled. */
  @Binding var toEnd: Bool
  let onOpen: (Int) -> Void
  @Environment(\.theme) private var theme

  /** The ending asked about. Checking another set takes the question back. */
  @State private var asking: Asking? = FakeScreen.asking.flatMap(Asking.init)

  enum Asking: String { case finish, discard }

  var body: some View {
    let left = workout.setCount - workout.doneCount

    // In a stack of its own, so what scrolls up fades under the time as on Home.
    NavigationStack {
      ScrollViewReader { list in
        List {
          VStack(spacing: 0) {
            Text(workout.name)
              .font(.headline)
              .lineLimit(1)
              .minimumScaleFactor(0.8)
            Clock(startedAt: workout.startedAt)
          }
          .frame(maxWidth: .infinity)
          .listRowBackground(Color.clear)
          ForEach(Array(workout.exercises.enumerated()), id: \.element.id) { index, exercise in
            let done = exercise.sets.filter(\.done).count
            Button { onOpen(index) } label: {
              HStack(spacing: 10) {
                Ring(done: done, total: exercise.sets.count)
                VStack(alignment: .leading, spacing: 1) {
                  Text(exercise.name)
                    .font(.headline)
                    .lineLimit(2)
                  Text("\(done)/\(exercise.sets.count) Sets")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
              }
              .padding(.vertical, 4)
            }
          }
          VStack(spacing: 6) {
            if workout.doneCount > 0 {
              CapsuleButton(title: asking == .finish ? "Finish? \(left) left" : "Finish", fill: AnyShapeStyle(theme.fill)) {
                if left == 0 || asking == .finish {
                  Haptics.success()
                  store.finish()
                } else {
                  Haptics.tap()
                  asking = .finish
                }
              }
            }
            // Red once asked, as the system's destructive buttons are: a second tap throws the workout away.
            CapsuleButton(
              title: asking == .discard ? "Discard?" : "Discard",
              fill: asking == .discard ? AnyShapeStyle(.red) : AnyShapeStyle(.quaternary),
              role: .destructive
            ) {
              if asking == .discard {
                Haptics.warning()
                store.discard()
              } else {
                Haptics.tap()
                asking = .discard
              }
            }
          }
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 0, trailing: 0))
          .id(Self.end)
        }
        .dynamicTypeSize(...(Screen.compact ? DynamicTypeSize.large : .xLarge))
        .animation(.easeOut(duration: 0.15), value: asking)
        .onChange(of: workout.doneCount) { asking = nil }
        // The last set checked: what's left is to finish. Scrolled once the page shows, as the
        // list off screen may not be there yet to scroll.
        .onChange(of: shown && toEnd, initial: true) { _, now in
          guard now else { return }
          toEnd = false
          withAnimation(.easeOut(duration: 0.25)) { list.scrollTo(Self.end, anchor: .bottom) }
        }
        .onAppear {
          if FakeScreen.asking != nil || FakeScreen.bottom { list.scrollTo(Self.end, anchor: .bottom) }
        }
      }
    }
  }

  private static let end = "end"
}

/** Stands in for an exercise picture, and says how far along it is. */
private struct Ring: View {
  let done: Int
  let total: Int
  @Environment(\.theme) private var theme

  var body: some View {
    ZStack {
      Circle().stroke(.quaternary, lineWidth: 3)
      if done > 0 {
        Circle()
          .trim(from: 0, to: Double(done) / Double(max(total, 1)))
          .stroke(theme.text, style: StrokeStyle(lineWidth: 3, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
      if total > 0 && done == total {
        Image(systemName: "checkmark")
          .font(.system(size: 12, weight: .bold))
          .foregroundStyle(theme.text)
      }
    }
    .frame(width: 28, height: 28)
    .animation(.easeOut(duration: 0.2), value: done)
    .accessibilityHidden(true)
  }
}

/** The workout's time so far, as on its second page and the empty one. */
struct Clock: View {
  let startedAt: Millis

  var body: some View {
    Text(date(startedAt), style: .timer)
      .font(.system(.title2, design: .rounded).weight(.semibold))
      .monospacedDigit()
  }
}

/** Finish, Discard or Copy Workout: a full-width capsule, 44 points tall. */
struct CapsuleButton: View {
  let title: String
  let fill: AnyShapeStyle
  var role: ButtonRole?
  let action: () -> Void

  var body: some View {
    Button(role: role, action: action) {
      Text(title)
        .fontWeight(.semibold)
        .foregroundStyle(.white)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, minHeight: 44)
        .background(Capsule().fill(fill))
        .contentShape(Capsule())
    }
    .buttonStyle(Pressable())
  }
}
