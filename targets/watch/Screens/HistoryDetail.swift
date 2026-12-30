import SwiftUI

/** A workout that's done: what it came to, with Copy Workout to start it again, and then each set. */
struct HistoryDetail: View {
  let store: Store
  let entry: HistoryEntry
  /** The part of the body it was for. */
  let part: String?
  let unit: String
  @Environment(\.theme) private var theme

  var body: some View {
    Rows(back: true) {
      Page {
        BodyPicture(part: part, light: 0.62)
        summary
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.leading, side)
          .padding(.top, pt(screen.page.name + 20))
        if !entry.exercises.isEmpty {
          Main("Copy Workout") {
            Haptics.tap()
            store.copy(entry)
          }
        }
      }
      // By place: the phone sends a past workout's exercises without ids.
      ForEach(Array(entry.exercises.enumerated()), id: \.offset) { _, exercise in
        VStack(alignment: .leading, spacing: 1) {
          let (name, equipment) = splitName(exercise.name)
          Text("\(Text(name).rowName())\(Text(equipment.map { " \($0)" } ?? "").rowAbout().foregroundStyle(Color.dim))")
            .padding(.bottom, 1)
          ForEach(Array(exercise.sets.enumerated()), id: \.offset) { index, set in
            HStack(spacing: 0) {
              Text(exercise.setMark(index)).foregroundStyle(Color.dim).frame(minWidth: 22, alignment: .leading)
              Text(formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)))
            }
            .accessibilityElement(children: .combine)
          }
          .font(.caption2.weight(.medium).monospacedDigit())
        }
        .padding(.horizontal, side)
        .padding(.vertical, 7)
      }
      Color.clear.frame(height: 20)
    }
  }

  private var summary: some View {
    let small = screen.page.small
    let room = screen.page.wide - 2 * screen.page.pad - 4
    let volume = formatVolume(entry.volumeKg, unit).components(separatedBy: " ")
    return VStack(alignment: .leading, spacing: 0) {
      Line(screen.page.nameSize, room: room, least: 0.8, .leading) { Text(entry.name).type($0, .semibold, spacing: -0.02) }
        .line(21)
      Text(dayLabel(entry.startedAt, now: millis(Date()))).type(small).foregroundStyle(Color.dim).line(17)
      if entry.volumeKg > 0 {
        Text("\(Text(volume[0]).type(screen.page.titleSize + 2, .semibold, spacing: -0.035))\(Text(" \(volume[1])").type(14).foregroundStyle(Color.dim))")
          .line(screen.page.titleSize + 8)
          .padding(.top, pt(8))
      }
      HStack(spacing: pt(7)) {
        Text("\(formatMinutes(entry.endedAt - entry.startedAt)) · \(setsLabel(entry.setCount))").type(small).foregroundStyle(Color.dim)
        if entry.recordCount > 0 {
          Text(entry.recordCount == 1 ? "1 PR" : "\(entry.recordCount) PRs").type(11.5, .semibold)
            .padding(.horizontal, pt(6))
            .frame(height: pt(17))
            .background(theme.fill, in: .rect(cornerRadius: pt(6)))
        }
      }
      .line(17)
      .padding(.top, pt(5))
    }
  }
}
