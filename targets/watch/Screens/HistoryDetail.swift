import SwiftUI

/** A past workout: when, how much, what was done, and Copy Workout to start it again. */
struct HistoryDetail: View {
  let store: Store
  let entry: HistoryEntry
  let unit: String
  @Environment(\.theme) private var theme

  var body: some View {
    List {
      VStack(spacing: 2) {
        Text(entry.name)
          .font(.headline)
          .multilineTextAlignment(.center)
          .lineLimit(2)
        Text(dayLabel(entry.startedAt, now: millis(Date())))
          .font(.footnote)
          .foregroundStyle(.secondary)
        if entry.volumeKg > 0 {
          Text(formatVolume(entry.volumeKg, unit))
            .font(.system(.title2, design: .rounded).weight(.bold))
            .padding(.top, 4)
        }
        Text("\(formatMinutes(entry.endedAt - entry.startedAt)) · \(setsLabel(entry.setCount))")
          .font(.footnote)
          .foregroundStyle(.secondary)
        if entry.recordCount > 0 {
          Text(entry.recordCount == 1 ? "1 PR" : "\(entry.recordCount) PRs")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(theme.text)
        }
      }
      .frame(maxWidth: .infinity)
      .listRowBackground(Color.clear)
      if !entry.exercises.isEmpty {
        CapsuleButton(title: "Copy Workout", fill: AnyShapeStyle(theme.fill)) {
          Haptics.tap()
          store.copy(entry)
        }
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets())
      }
      // By place: the phone sends a past workout's exercises without ids.
      ForEach(Array(entry.exercises.enumerated()), id: \.offset) { _, exercise in
        VStack(spacing: 2) {
          Text(exercise.name)
            .font(.footnote.weight(.semibold))
            .multilineTextAlignment(.center)
            .padding(.bottom, 2)
          ForEach(Array(exercise.sets.enumerated()), id: \.offset) { _, set in
            Text(tag(set.tag) + formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)))
              .foregroundStyle(.secondary)
              .monospacedDigit()
          }
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
      }
    }
    .dynamicTypeSize(...(Screen.compact ? DynamicTypeSize.large : .xLarge))
  }

  /** A set that isn't a plain working set, marked as the phone marks it. */
  private func tag(_ tag: String) -> String {
    switch tag {
    case "warmup": "W  "
    case "drop": "D  "
    case "failure": "F  "
    default: ""
    }
  }
}
