import SwiftUI
import WidgetKit

/** What's to be done today, and once it is, tomorrow. */
struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    // The first widget's own, so that one on a Home Screen turns into this.
    StaticConfiguration(kind: "UpNext", provider: Days()) { TodayView(moment: $0) }
      .configurationDisplayName("Today")
      .description("Your workout today, and tomorrow's once it's done.")
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryInline, .accessoryRectangular])
      .contentMarginsDisabled()
  }
}

/** What there is to say, whichever its size. */
struct TodayWords {
  var label = ""
  /** The workout under way began then, and `label` counts from it. */
  var since: Millis?
  var name = "Wellstead"
  var line: String?
  var done: HomeDay.Today.Done?
  var button = "Open"
  var url = "dailygoals://"
  var then: HomeDay.Words?
  var lifts: [HomeDay.Lift] = []
  var picture: Drawn?
  var grey: Drawn?
  /** Someone resting. */
  var seated = false
  var share: Double?
  /** As the small one and the Lock Screen have room for, and shorter still. */
  var when = ""
  var brief: String?
  var short = "Wellstead"
  var starts = false

  init(_ moment: Moment) {
    if let card = moment.card {
      self = Self(card)
      return
    }
    guard let today = moment.day?.today else { return }
    label = today.label
    when = today.when
    name = today.name
    short = today.name
    line = today.line
    done = today.done
    then = today.then
    lifts = today.lifts
    picture = today.picture
    grey = today.grey
    seated = today.name == "Rest Day"
    starts = today.start != nil
    button = starts ? "Start" : ""
    url = today.start ?? "dailygoals://"
  }

  private init(_ card: CardMemory) {
    let (plan, at) = (card.plan, card.state.at)
    let set = plan.sets[at]
    label = plan.name
    since = plan.startedAt
    name = set.lift
    line = [set.place, set.load].filter { !$0.isEmpty }.joined(separator: " · ")
    button = "Resume"
    url = "dailygoals://workout"
    let done = plan.done + at
    then = HomeDay.Words(label: "Sets", name: "\(done) of \(plan.of)")
    // The lifts still to come, each by its next set.
    lifts = plan.sets.dropFirst(at + 1).filter { $0.fresh && $0.does != .open }.map { HomeDay.Lift(name: $0.lift, load: $0.load) }
    picture = set.picture
    share = Double(done) / Double(max(plan.of, 1))
    when = set.place.isEmpty ? set.lift : "\(set.lift) · \(set.place.replacingOccurrences(of: "Set ", with: ""))"
    brief = set.lift
    short = set.load.isEmpty ? set.lift : set.load
    starts = true
  }
}

struct TodayView: View {
  let moment: Moment
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let words = TodayWords(moment)
    switch family {
    case .accessoryInline: Text(words.when.isEmpty ? words.short : "\(words.when): \(words.short)").containerBackground(.clear, for: .widget)
    case .accessoryRectangular: TodayLine(words: words)
    default:
      Stage(looks: moment.home?.data.looks) { look, size in
        switch family {
        case .systemSmall: Small(words: words, plates: moment.home?.data.plates, look: look, size: size)
        case .systemLarge: Large(words: words, look: look, size: size)
        default: Medium(words: words, look: look, size: size)
        }
      }
      .widgetURL(link(family == .systemSmall || !words.starts ? words.url : words.since == nil ? "dailygoals://" : words.url))
    }
  }
}

/** A workout's name and its time, which runs. */
private struct Label: View {
  let words: TodayWords
  let look: Look

  private var text: Text {
    guard let since = words.since else { return Text(words.label) }
    return Text("\(words.label) · \(Text(timerInterval: Date(millis: since)...Date(millis: since + 24 * 3_600_000), countsDown: false))")
  }

  var body: some View { text.type(13, .semibold).monospacedDigit().foregroundStyle(look.second).line(17) }
}

/** The day, or the lift under way and which of its sets, which a long name leaves no room for. */
private struct When: View {
  let words: TodayWords

  var body: some View {
    ViewThatFits(in: .horizontal) {
      if words.brief != nil { Text(words.when).type(13, .semibold).lineLimit(1) }
      Text(words.brief ?? words.when).type(13, .semibold).lineLimit(1).minimumScaleFactor(0.8)
    }
    .frame(height: 17)
  }
}

/** Start or Resume, and beside it what's next. */
private struct Foot: View {
  let words: TodayWords
  let look: Look

  var body: some View {
    HStack(spacing: 14) {
      if !words.button.isEmpty {
        Link(destination: link(words.url)) { Pill(look: look, words: words.button, symbol: words.button == "Start" ? "play.fill" : nil) }
      }
      if let then = words.then { Under(look: look, words: then) }
    }
  }
}

private struct Medium: View {
  let words: TodayWords
  let look: Look
  let size: CGSize

  var body: some View {
    let right = size.width - 338
    ZStack(alignment: .topLeading) {
      Behind(look: look, x: 262 + right, y: 62, radius: 118, strength: words.seated ? 0.7 : 1)
      if let picture = words.picture {
        // The one resting is shown whole, down to where the words are.
        Shown(
          picture: picture, look: look,
          laid: words.seated
            ? Laid(width: 134, left: 196 + right, top: 10, fade: 116...160)
            : Laid(width: 150, left: 188 + right, top: -14, fade: 86...(size.height - 7)),
          size: size)
      }
      VStack(alignment: .leading, spacing: 0) {
        if let done = words.done {
          Text("Today").type(13, .semibold).foregroundStyle(look.second).line(17)
          DoneLine(look: look, done: done)
          Spacer(minLength: 0)
        }
        if !words.label.isEmpty { Label(words: words, look: look) }
        Text(words.name).type(28, .bold, tight: 0.02).line(33, least: 0.6)
        if let line = words.line {
          Text(line).type(words.since == nil ? 13 : 15, words.since == nil ? .medium : .semibold)
            .foregroundStyle(words.since == nil ? look.second : look.text).line(words.since == nil ? 18 : 20, least: 0.8)
        }
        if words.done == nil {
          Spacer(minLength: 0)
          Foot(words: words, look: look)
        }
      }
      .padding(.leading, 16).padding(.top, 15).padding(.bottom, 16).padding(.trailing, 122)
      .frame(width: size.width, height: size.height, alignment: .topLeading)
    }
    .overlay(alignment: .bottom) { if let share = words.share { Heat(look: look, share: share) } }
  }
}

/** The same, with every lift. */
private struct Large: View {
  let words: TodayWords
  let look: Look
  let size: CGSize

  var body: some View {
    let foot = words.done == nil && !words.button.isEmpty
    // The lifts stand under someone, who's smaller where there are many of them.
    let (under, deep) = (size.height - (foot ? 64 : 16), CGFloat(words.seated ? 200 : 170))
    let most = max(1, Int((under - 0.78 * deep) / 26))
    let shown = words.lifts.count > most ? most - 1 : words.lifts.count
    let k = min(1, max(0.78, (under - 26 * CGFloat(min(words.lifts.count, most))) / deep))
    ZStack(alignment: .topLeading) {
      Behind(look: look, x: size.width - 86, y: 100, radius: 150)
      if let picture = words.picture {
        Shown(
          picture: picture, look: look,
          laid: words.seated
            ? Laid(width: 188 * k, left: size.width - 75 - 103 * k, top: 14, fade: (162 * k)...(225 * k))
            : Laid(width: 214 * k, left: size.width - 85 - 118 * k, top: -34 * k, fade: (128 * k)...(198 * k)),
          size: size)
      }
      VStack(alignment: .leading, spacing: 0) {
        if let done = words.done {
          Text("Today").type(13, .semibold).foregroundStyle(look.second).line(17)
          DoneLine(look: look, done: done).padding(.bottom, 14)
        }
        if !words.label.isEmpty { Label(words: words, look: look) }
        Text(words.name).type(34, .bold, tight: 0.025).line(39, least: 0.6).padding(.trailing, 110)
        if words.since != nil || words.seated, let line = words.line {
          Text(line).type(15, .semibold).foregroundStyle(words.seated ? look.second : look.text).line(20, least: 0.8)
        }
        Spacer(minLength: 0)
        if words.seated, let then = words.then { Under(look: look, words: then).padding(.bottom, 8) }
        ForEach(Array(words.lifts.prefix(shown).enumerated()), id: \.offset) { _, lift in
          HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(lift.name).type(15, .medium).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            Text(lift.load).type(15, .semibold).monospacedDigit().lineLimit(1).layoutPriority(1)
          }
          .frame(height: 26)
          .accessibilityElement(children: .combine)
        }
        if words.lifts.count > most { Text("+\(words.lifts.count - shown)").type(15, .medium).foregroundStyle(look.second).frame(height: 26) }
        if foot { Foot(words: words, look: look).padding(.top, 12) }
      }
      .padding(.horizontal, 18).padding(.vertical, 16)
      .frame(width: size.width, height: size.height, alignment: .topLeading)
    }
    .overlay(alignment: .bottom) { if let share = words.share { Heat(look: look, share: share) } }
  }
}

private struct Small: View {
  let words: TodayWords
  let plates: HomeData.Plates?
  let look: Look
  let size: CGSize

  var body: some View {
    let k = size.width / 158
    ZStack(alignment: .topLeading) {
      Behind(look: look, x: size.width * 0.62, y: size.height * 0.36, radius: 92 * k, strength: words.seated ? 0.8 : 1)
      if let picture = words.picture {
        Shown(
          picture: picture, look: look,
          laid: words.seated
            ? Laid(width: 118 * k, left: 40 * k, top: 8 * k, fade: (67 * k)...(116 * k))
            : Laid(width: 152 * k, left: 25 * k, top: -33 * k, fade: (58 * k)...(106 * k)),
          size: size)
      }
      SwiftUI.Group {
        if words.starts {
          Image(systemName: "play.fill").font(.system(size: 13, weight: .heavy)).foregroundStyle(look.onButton)
            .frame(width: 34, height: 34)
            .background(LinearGradient(colors: look.button, startPoint: .top, endPoint: .bottom), in: Circle())
            .accessibilityLabel(words.button)
        } else if let plates, words.done != nil || words.seated {
          Plate(name: plates.name(words.done == nil ? .rest : .done, today: false), size: 28, look: look)
            .accessibilityLabel(words.done.map { "\($0.name) done" } ?? "")
        }
      }
      .padding(14)
      VStack(alignment: .leading, spacing: 0) {
        Spacer(minLength: 0)
        if !words.when.isEmpty { When(words: words).foregroundStyle(look.second) }
        Text(words.short).type(23, .bold, tight: 0.02).line(27, least: 0.6)
      }
      .padding(.leading, 16).padding(.trailing, 12).padding(.bottom, 14)
    }
    .overlay(alignment: .bottom) { if let share = words.share { Heat(look: look, share: share) } }
  }
}

/** On the Lock Screen, in the one colour iOS draws there. */
private struct TodayLine: View {
  let words: TodayWords
  @Environment(\.displayScale) private var scale

  var body: some View {
    GeometryReader { space in
      let tall = space.size.height
      let k = tall / 72
      HStack(spacing: 0) {
        VStack(alignment: .leading, spacing: 0) {
          When(words: words).foregroundStyle(.white.opacity(0.78))
          Text(words.short).type(19, .bold, tight: 0.015).line(23, least: 0.6)
          Text(third).type(13, .medium).foregroundStyle(.white.opacity(0.78)).line(18, least: 0.8)
        }
        Spacer(minLength: 4)
        if let body = words.grey?.cut(dark: true, Laid(width: 76 * k, left: -8 * k, top: -5 * k, fade: (53 * k)...tall), in: CGSize(width: 62 * k, height: tall), scale: scale) {
          Image(uiImage: body).inkless().accessibilityHidden(true)
        }
      }
      .frame(height: tall)
    }
    .containerBackground(.clear, for: .widget)
    .widgetURL(link(words.starts && words.since == nil ? "dailygoals://" : words.url))
  }

  private var third: String {
    if words.since != nil { return words.then?.name.appending(" sets") ?? "" }
    if words.seated { return words.line ?? words.then.map { "\($0.name) \($0.label == "Tomorrow" ? "tomorrow" : "on \($0.label)")" } ?? "" }
    return words.lifts.isEmpty ? "" : "\(words.lifts.count) \(words.lifts.count == 1 ? "exercise" : "exercises")"
  }
}
