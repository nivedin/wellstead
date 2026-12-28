import AppIntents
import SwiftUI
import WidgetKit

/** Logs some on the widget, with the app shut: the app writes it down when it next runs. */
struct LogIntent: AppIntent {
  static let title: LocalizedStringResource = "Log"
  static let isDiscoverable = false

  @Parameter(title: "Of") var kind: String
  @Parameter(title: "Amount") var amount: Int

  init() {}

  init(_ kind: HomeTap.Kind, _ amount: Int) {
    self.kind = kind.rawValue
    self.amount = amount
  }

  func perform() async throws -> some IntentResult {
    if let kind = HomeTap.Kind(rawValue: kind) {
      HomeKeeper.log(kind, amount)
      await Reminders.logged(kind)
    }
    return .result()
  }
}

/** The day's protein: someone lit from their feet up, as far as the day's got. */
struct ProteinWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Protein", provider: Days()) { AmountView(moment: $0, kind: .protein) }
      .configurationDisplayName("Protein")
      .description("Your protein today, and one tap to log more.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

/** The day's water: its bottle, as full as the day's got. */
struct WaterWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Water", provider: Days()) { AmountView(moment: $0, kind: .water) }
      .configurationDisplayName("Water")
      .description("Your water today, and one tap to log more.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

private struct AmountView: View {
  let moment: Moment
  let kind: HomeTap.Kind
  @Environment(\.widgetFamily) private var family

  private var protein: Bool { kind == .protein }

  var body: some View {
    let data = moment.home?.data
    let amount = moment.home?.amount(kind, at: moment.now) ?? 0
    let goal = (protein ? data?.protein.goal : data?.water.goal) ?? 0
    let more = (protein ? data?.protein.usual : data?.water.glass) ?? (protein ? 30 : 250)
    let unit = protein ? "g" : data?.water.unit ?? "ml"
    let page = link(protein ? "dailygoals://protein" : "dailygoals://water")
    if family == .accessoryCircular {
      let litres = !protein && unit == "ml"
      Dial(big: litres ? (Double(amount) / 1000).formatted(.number.precision(.fractionLength(1))) : "\(amount)", small: litres ? "L" : protein ? "g" : "oz", drop: 2) {
        Gauge270(share: share(amount, of: goal))
      }
      .accessibilityLabel("\(protein ? "Protein" : "Water"), \(amount) of \(goal) \(unit)")
      .widgetURL(page)
    } else {
      Stage(looks: data?.looks) { look, size in
        let k = size.width / 158
        let reached = goal > 0 && amount >= goal
        ZStack(alignment: .topLeading) {
          Behind(look: look, x: size.width - 36, y: size.height * 0.55, radius: 84 * k)
          if protein {
            Figure(figure: data?.figure, share: share(amount, of: goal), look: look, size: size)
          } else {
            Bottle(share: share(amount, of: goal), look: look, size: size)
          }
          VStack(alignment: .leading, spacing: 0) {
            Text(protein ? "Protein" : "Water").type(13, .semibold).foregroundStyle(look.second).line(17)
            Text(amount.formatted()).type(protein ? 38 : 32, .bold, tight: 0.045).line(40, least: 0.6).answersTaps().padding(.leading, -1)
            if goal > 0 {
              HStack(spacing: 4) {
                if reached { Tick(look: look) }
                Text("of \(goal.formatted()) \(unit)").type(13, .semibold, tight: 0.02).foregroundStyle(reached ? look.accent : look.second).widgetAccentable(reached).lineLimit(1)
              }
              .frame(height: 17)
            }
          }
          .padding(.leading, 16).padding(.top, 14).padding(.trailing, 48 * k)
          .accessibilityElement(children: .combine)
          Button(intent: LogIntent(kind, more)) {
            Pill(look: look, words: "\(more.formatted()) \(unit)", symbol: "plus", size: protein ? 16 : 15, pad: protein ? 14 : 11, gap: protein ? 6 : 4)
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Log \(more) \(unit)")
          .padding(14)
          .frame(width: size.width, height: size.height, alignment: .bottomLeading)
        }
      }
      .widgetURL(page)
    }
  }
}

/** Someone lit up to a line, with a soft edge. */
private struct Figure: View {
  let figure: HomeData.Figure?
  let share: Double
  let look: Look
  let size: CGSize

  var body: some View {
    if let figure {
      let k = size.width / 158
      let tall = 146 * k
      let wide = tall * 264 / 832
      let laid = Laid(width: wide, left: size.width - 14 - wide, top: 6 * k)
      let line = 1 - share
      Shown(picture: Drawn(name: figure.plain, from: 0), look: look, laid: laid, size: size)
      if share > 0 {
        Shown(picture: Drawn(name: figure.lit, from: 0), look: look, laid: laid, size: size)
          .brightness(look.plain ? 0.35 : 0)
          .mask(alignment: .top) {
            LinearGradient(
              stops: share >= 1 ? [.init(color: .white, location: 0)] : [
                .init(color: .clear, location: max(0, line - 0.05)), .init(color: .white, location: min(1, line + 0.04)),
              ],
              startPoint: .top, endPoint: .bottom)
              .frame(height: tall).offset(y: 6 * k)
          }
      }
    }
  }
}

/** The app's bottle, drawn for every twentieth of a day's water. */
private struct Bottle: View {
  let share: Double
  let look: Look
  let size: CGSize

  @Environment(\.displayScale) private var scale

  var body: some View {
    let k = size.width / 158
    let tall = 124 * k
    let wide = tall * 308 / 846
    let level = Int((share * 20).rounded(share < 1 ? .down : .toNearestOrAwayFromZero)) * 5
    let shown = share > 0 && level == 0 ? 5 : level
    if let url = Bundle.main.url(forResource: "bottle-\(look.dark ? "dark" : "light")-\(shown)", withExtension: "webp"),
      let bottle = UIImage(contentsOfFile: url.path)?.preparingThumbnail(of: CGSize(width: wide * scale, height: tall * scale)) {
      Image(uiImage: bottle).resizable().inkless().frame(width: wide, height: tall)
        .position(x: size.width - 8 * k - wide / 2, y: 17 * k + tall / 2)
        .accessibilityHidden(true)
    }
  }
}
