import SwiftUI

/**
 * The whole workout: how long it's run, its exercises, each with a ring for how far along it is, which
 * a tap opens at its first set left, and the two ways out of it, each asked about once on the button itself.
 */
struct Overview: View {
  let store: Store
  let workout: Workout
  /** Whether this page is the one on screen. */
  let shown: Bool
  /** Asked for when the last set is checked, and taken back here once scrolled. */
  @Binding var toEnd: Bool
  let onOpen: (Int) -> Void

  /** The ending asked about. Checking another set takes the question back. */
  @State private var asking: Asking? = FakeScreen.asking.flatMap(Asking.init)

  enum Asking: String { case finish, discard }

  var body: some View {
    ScrollViewReader { list in
      Rows(dots: true) {
        VStack(alignment: .leading, spacing: 0) {
          Line(screen.page.small, room: screen.page.wide - 2 * screen.page.pad - 4, .leading) { Text(workout.name).type($0).foregroundStyle(Color.dim) }
            .line(16)
          Elapsed(startedAt: workout.startedAt, size: screen.page.titleSize - 1.5, alignment: .leading)
        }
        .padding(.horizontal, side)
        .padding(.top, pt(screen.page.name + 2.5))
        .padding(.bottom, 5)
        ForEach(Array(workout.exercises.enumerated()), id: \.element.id) { index, exercise in
          ExerciseLine(exercise: exercise) { onOpen(index) }
        }
        endings.id(Self.end)
      }
      .overlay(alignment: .top) { PageDots(current: 1).ignoresSafeArea() }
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

  private static let end = "end"

  private var endings: some View {
    let left = workout.setCount - workout.doneCount
    return VStack(spacing: pt(7)) {
      if workout.doneCount > 0 {
        button(asking == .finish ? "Finish? \(left) left" : "Finish", .main) {
          if left == 0 || asking == .finish {
            Haptics.success()
            store.finish()
          } else {
            Haptics.tap()
            asking = .finish
          }
        }
      }
      button(asking == .discard ? "Discard?" : "Discard", asking == .discard ? .danger : .clear) {
        if asking == .discard {
          Haptics.warning()
          store.discard()
        } else {
          Haptics.tap()
          asking = .discard
        }
      }
    }
    .frame(maxWidth: .infinity)
    .padding(.top, 10)
    .padding(.bottom, screen.size.height - screen.dots + pt(5))
  }

  private func button(_ words: String, _ color: Color, action: @escaping () -> Void) -> some View {
    Button(role: color == .main ? nil : .destructive, action: action) {
      Pill(width: screen.page.wide - 2 * side, height: screen.page.button + 2, color: color) {
        Text(words).type(15.5, .semibold).foregroundStyle(color == .clear ? Color.dim : color == .main ? .onMain : .white)
      }
      .reaching(top: 3, bottom: 3)
    }
    .buttonStyle(Pressable())
  }
}

/** An exercise and how far along it is. */
private struct ExerciseLine: View {
  let exercise: ExerciseRow
  let action: () -> Void

  var body: some View {
    let done = exercise.sets.filter(\.done).count
    let all = !exercise.sets.isEmpty && done == exercise.sets.count
    let (name, equipment) = splitName(exercise.name)
    Button(action: action) {
      HStack(spacing: 10) {
        Progress(done: done, total: exercise.sets.count, all: all)
        VStack(alignment: .leading, spacing: 0) {
          Text(name).rowName().foregroundStyle(all ? Color.dim : .white)
          Text([equipment, "\(done)/\(exercise.sets.count)"].compactMap { $0 }.joined(separator: " · ")).rowAbout()
            .monospacedDigit()
            .foregroundStyle(Color.dim)
        }
        .lineLimit(2)
        .multilineTextAlignment(.leading)
      }
      .padding(.vertical, 4)
      .row()
    }
    .buttonStyle(Pressable())
  }
}

/** How far along an exercise is, and a tick once it's all done. */
private struct Progress: View {
  let done: Int
  let total: Int
  let all: Bool
  @Environment(\.theme) private var theme

  var body: some View {
    ZStack {
      Circle().stroke(.white.opacity(0.16), lineWidth: 2.6)
      if done > 0 {
        Circle()
          .trim(from: 0, to: Double(done) / Double(max(total, 1)))
          .stroke(theme.text, style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
      if all { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(theme.text) }
    }
    .frame(width: 23.4, height: 23.4)
    .padding(1.3)
    .animation(.easeOut(duration: 0.2), value: done)
    .accessibilityHidden(true)
  }
}
