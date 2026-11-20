import SwiftUI

/**
 * The workout's second page: its name and clock, and the two ways out of it, each asked about once
 * on the button itself. Its exercises come with the full workout.
 */
struct Overview: View {
  let store: Store
  let workout: Workout
  @Environment(\.theme) private var theme

  /** The ending asked about. Checking another set takes the question back. */
  @State private var asking: Asking? = FakeScreen.asking.flatMap(Asking.init)

  enum Asking: String { case finish, discard }

  var body: some View {
    let left = workout.setCount - workout.doneCount

    VStack(spacing: 6) {
      Text(workout.name)
        .font(.headline)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
      Clock(startedAt: workout.startedAt)
        .padding(.bottom, 6)
      if workout.doneCount > 0 {
        EndButton(title: asking == .finish ? "Finish? \(left) left" : "Finish", fill: AnyShapeStyle(theme.fill)) {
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
      EndButton(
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
    .padding(.horizontal, 8)
    .frame(maxHeight: .infinity)
    .dynamicTypeSize(...(Screen.compact ? DynamicTypeSize.large : .xLarge))
    .animation(.easeOut(duration: 0.15), value: asking)
    .onChange(of: workout.doneCount) { asking = nil }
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

/** Finish or Discard: a full-width capsule, 44 points tall. */
private struct EndButton: View {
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
