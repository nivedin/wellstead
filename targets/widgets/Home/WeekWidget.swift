import SwiftUI
import WidgetKit

/** The week's workouts, a plate a day. */
struct WeekWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ThisWeek", provider: Days()) { WeekView(moment: $0) }
      .configurationDisplayName("This Week")
      .description("Your workouts and steps, day by day.")
      .supportedFamilies([.systemSmall, .systemLarge, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

private struct WeekView: View {
  let moment: Moment
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let week = moment.day?.week
    if family == .accessoryCircular {
      Dial(big: "\(week?.count ?? 0)", small: (week?.of ?? 0) > 0 ? "of \(week!.of)" : "days") {
        Parts(done: week?.count ?? 0, all: (week?.of ?? 0) > 0 ? week!.of : 7)
      }
      .accessibilityLabel(week.map(said) ?? "Wellstead")
      .widgetURL(link("dailygoals://profile"))
    } else {
      Stage(looks: moment.home?.data.looks) { look, size in
        if let home = moment.home, let week {
          if family == .systemLarge {
            WeekRows(week: week, plates: home.data.plates, look: look, size: size)
          } else {
            WeekPlates(week: week, steps: home.steps(at: moment.now), goal: home.data.steps?.goal ?? 0, plates: home.data.plates, look: look)
          }
        }
      }
      .widgetURL(link("dailygoals://profile"))
    }
  }
}

private func said(_ week: HomeDay.Week) -> String {
  week.of > 0 ? "\(week.count) of \(week.of) workouts this week" : "\(week.count) \(week.count == 1 ? "workout" : "workouts") this week"
}

/** Monday first, as the week goes. */
private let names: (letters: [String], short: [String], long: [String]) = {
  let (calendar, monday) = (Calendar.current, { (all: [String]) in Array(all[1...]) + [all[0]] })
  return (monday(calendar.veryShortStandaloneWeekdaySymbols), monday(calendar.shortStandaloneWeekdaySymbols), monday(calendar.standaloneWeekdaySymbols))
}()

struct Plate: View {
  let name: String
  let size: CGFloat
  let look: Look

  @Environment(\.displayScale) private var scale

  var body: some View {
    Color.clear.frame(width: size, height: size).overlay {
      if let shown = Drawn(name: name, from: 0).cut(dark: look.dark, Laid(width: size), in: CGSize(width: size, height: size), scale: scale) {
        Image(uiImage: shown).inkless()
      }
    }
  }
}

/** The number of workouts, and against the plan. */
private struct Count: View {
  let week: HomeDay.Week
  let look: Look

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text("\(week.count)").type(44, .bold, tight: 0.04).monospacedDigit().line(44)
      Text(week.of > 0 ? "of \(week.of)" : week.count == 1 ? "workout" : "workouts").type(17, .semibold).foregroundStyle(look.second).lineLimit(1)
    }
    .accessibilityElement()
    .accessibilityLabel(said(week))
  }
}

private struct WeekPlates: View {
  let week: HomeDay.Week
  let steps: (days: [Int], today: Int?)?
  let goal: Int
  let plates: HomeData.Plates
  let look: Look

  var body: some View {
    let most = max(steps?.days.max() ?? 0, goal, 1)
    VStack(spacing: 0) {
      HStack(alignment: .top) {
        Count(week: week, look: look)
        Spacer(minLength: 0)
        if let steps {
          VStack(alignment: .trailing, spacing: 0) {
            Text(steps.today.map { $0.formatted() } ?? "–").type(13, .bold).monospacedDigit().line(16)
            Text("steps").type(11, .medium).foregroundStyle(look.second).line(14)
          }
          .padding(.top, 5)
          .accessibilityElement(children: .combine)
        }
      }
      Spacer(minLength: 0)
      HStack(alignment: .bottom, spacing: 0) {
        ForEach(0..<7, id: \.self) { i in
          let day = week.days[i]
          let walked = steps?.days.indices.contains(i) == true && i <= week.today ? steps!.days[i] : 0
          VStack(spacing: 4) {
            if walked > 0 {
              Capsule().fill(i == week.today ? look.accent : look.bar).frame(width: 5, height: max(5, 30 * CGFloat(walked) / CGFloat(most)))
            }
            Plate(name: plates.name(day.plate, today: i == week.today), size: 18, look: look).opacity(day.faint ? 0.55 : 1)
            Text(names.letters[i]).type(11, .semibold).foregroundStyle(i == week.today ? look.text : look.second).line(13)
          }
          .frame(width: 18)
          .accessibilityElement()
          .accessibilityLabel([names.long[i], day.name].filter { !$0.isEmpty }.joined(separator: ", "))
          if i < 6 { Spacer(minLength: 0) }
        }
      }
    }
    .padding(EdgeInsets(top: 13, leading: 15, bottom: 13, trailing: 14))
  }
}

private struct WeekRows: View {
  let week: HomeDay.Week
  let plates: HomeData.Plates
  let look: Look
  let size: CGSize

  var body: some View {
    ZStack(alignment: .topLeading) {
      Behind(look: look, x: size.width - 82, y: 130, radius: 150)
      Shown(picture: week.picture, look: look, laid: Laid(width: 208, left: size.width - 180, top: -10, fade: 230...(size.height - 7)), size: size)
      VStack(alignment: .leading, spacing: 0) {
        Count(week: week, look: look).padding(.bottom, 2)
        ForEach(0..<7, id: \.self) { i in
          let day = week.days[i]
          let next = i == week.next
          let rest = day.plate == .rest
          Spacer(minLength: 0)
          HStack(spacing: 10) {
            Plate(name: plates.name(day.plate, today: i == week.today), size: 24, look: look).opacity(day.faint ? 0.6 : 1)
            Text(names.short[i]).type(13, .semibold).foregroundStyle(next ? look.accent : look.second).lineLimit(1).frame(width: 32, alignment: .leading)
            Text(day.name).type(next ? 21 : 17, rest ? .regular : next ? .bold : .semibold, tight: 0.015)
              .foregroundStyle(rest || day.plate == .done ? look.second : look.text).line(24, least: 0.7)
          }
          .frame(height: 34)
          .accessibilityElement(children: .combine)
        }
      }
      .padding(.leading, 18).padding(.vertical, 16).padding(.trailing, 96)
      .frame(width: size.width, height: size.height, alignment: .topLeading)
    }
  }
}
