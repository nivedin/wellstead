import SwiftUI
import WidgetKit

/** Weeks in a row, a plate for each. */
struct StreakWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Streak", provider: Days()) { StreakView(moment: $0) }
      .configurationDisplayName("Streak")
      .description("Weeks in a row, a plate for each.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

private struct StreakView: View {
  let moment: Moment
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let streak = moment.day?.streak
    if family == .accessoryCircular {
      Dial(big: "\(streak?.number ?? 0)", small: streak?.unit ?? "weeks") {
        Rim()
      }
      .accessibilityLabel(streak.map { "\($0.number) \($0.unit), \($0.line)" } ?? "Wellstead")
      .widgetURL(link("dailygoals://streak?sheet=1"))
    } else {
      Stage(looks: moment.home?.data.looks) { look, size in
        if let streak {
          let k = size.width / 158
          ZStack(alignment: .topLeading) {
            Behind(look: look, x: size.width - 56, y: size.height - 40, radius: 100 * k, strength: 0.9)
            Shown(picture: streak.picture, look: look, laid: Laid(width: 138 * k, left: 27 * k, top: size.height - 85 * k), size: size)
            VStack(alignment: .leading, spacing: 0) {
              HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text("\(streak.number)").type(40, .bold, tight: 0.04).line(41)
                Text(streak.unit).type(17, .semibold).lineLimit(1)
              }
              Text(streak.line).type(13, .semibold).foregroundStyle(look.accent).widgetAccentable().line(17, least: 0.7)
            }
            .padding(.leading, 16).padding(.top, 11).padding(.trailing, 12)
            .accessibilityElement(children: .combine)
          }
        }
      }
      .widgetURL(link("dailygoals://streak?sheet=1"))
    }
  }
}
