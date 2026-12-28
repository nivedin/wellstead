import SwiftUI
import WidgetKit

/** The colours a widget's drawn in: the app's, dark or light, or iOS's own once they're set to be clear or tinted. */
struct Look {
  let dark: Bool
  /** iOS draws it in one colour, by how solid each part is. */
  let plain: Bool
  let text: Color
  let second: Color
  let faint: Color
  let accent: Color
  let hot: Color
  let pool: Color
  let bar: Color
  let button: [Color]
  let onButton: Color

  init(_ looks: HomeData.Looks?, dark: Bool, plain: Bool) {
    self.dark = dark || plain
    self.plain = plain
    let own = dark ? looks?.dark : looks?.light
    if plain {
      text = .white
      second = .white.opacity(0.74)
      faint = .white.opacity(0.26)
      accent = .white
      hot = .white
      pool = .clear
      bar = .white.opacity(0.42)
      button = [.white.opacity(0.30), .white.opacity(0.30)]
      onButton = .white
    } else if dark {
      text = .white
      second = .second
      faint = .white.opacity(0.24)
      accent = Color(hex: own?.accent ?? "#E0607E")
      hot = Color(hex: own?.hot ?? "#FF3D6E")
      pool = Color(hex: own?.pool ?? "#78545C").opacity(0.42)
      bar = .white.opacity(0.30)
      button = [.white, Color(hex: "#F0ECEB")]
      onButton = Color(hex: "#0B0B0C")
    } else {
      let ink = Color(hex: "#34343C")
      text = Color(hex: "#131316")
      second = ink.opacity(0.82)
      faint = ink.opacity(0.26)
      accent = Color(hex: own?.accent ?? "#8C1D40")
      hot = Color(hex: own?.hot ?? "#C2224F")
      pool = .clear
      bar = ink.opacity(0.26)
      button = [Color(hex: "#26262A"), Color(hex: "#101012")]
      onButton = .white
    }
  }
}

/** A widget's stage: its look, its size, and a thin light round its edge. */
struct Stage<Content: View>: View {
  let looks: HomeData.Looks?
  @ViewBuilder let content: (Look, CGSize) -> Content

  @Environment(\.colorScheme) private var scheme
  @Environment(\.widgetRenderingMode) private var mode

  var body: some View {
    let dark = scheme == .dark
    let look = Look(looks, dark: dark, plain: mode != .fullColor)
    GeometryReader { space in content(look, space.size).foregroundStyle(look.text) }
      .overlay { ContainerRelativeShape().strokeBorder(dark ? .white.opacity(0.14) : .black.opacity(0.05), lineWidth: 0.5) }
      .containerBackground(for: .widget) {
        if dark { Color.black } else { LinearGradient(colors: [.white, Color(hex: "#F1F1F6")], startPoint: .top, endPoint: .bottom) }
      }
  }
}

/** A picture laid out as large as the stage. */
struct Shown: View {
  let picture: Drawn
  let look: Look
  let laid: Laid
  let size: CGSize

  @Environment(\.displayScale) private var scale

  var body: some View {
    if let shown = picture.cut(dark: look.dark, laid, in: size, scale: scale) {
      Image(uiImage: shown).inkless().frame(width: size.width, height: size.height).accessibilityHidden(true)
    }
  }
}

extension Image {
  /** In its own greys where iOS draws in one colour, which would fill in its outline. */
  @ViewBuilder func inkless() -> some View {
    if #available(iOS 18.0, *) { widgetAccentedRenderingMode(.desaturated) } else { self }
  }
}

/** A light behind someone. */
struct Behind: View {
  let look: Look
  let x: CGFloat
  let y: CGFloat
  let radius: CGFloat
  var strength = 1.0

  var body: some View { Pool(colour: look.pool.opacity(strength), radius: radius).position(x: x, y: y) }
}

/** The one thing there's to do, as a pill. */
struct Pill: View {
  let look: Look
  let words: String
  var symbol: String?
  var size: CGFloat = 16
  var pad: CGFloat = 18
  var gap: CGFloat = 7

  var body: some View {
    HStack(spacing: gap) {
      if let symbol { Image(systemName: symbol).font(.system(size: size - 4, weight: .heavy)) }
      Text(words).type(size, .bold).lineLimit(1)
    }
    .foregroundStyle(look.onButton)
    .padding(.horizontal, pad)
    .frame(height: 36)
    .background(LinearGradient(colors: look.button, startPoint: .top, endPoint: .bottom), in: Capsule())
    .fixedSize()
  }
}

/** Two short lines beside the pill. */
struct Under: View {
  let look: Look
  let words: HomeDay.Words

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(words.label).type(12, .medium).foregroundStyle(look.second).line(16, least: 0.8)
      Text(words.name).type(15, .semibold).line(19, least: 0.7)
    }
  }
}

/** What's been done today. */
struct DoneLine: View {
  let look: Look
  let done: HomeDay.Today.Done

  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(look.accent).widgetAccentable()
      Text(done.name).type(15, .semibold).lineLimit(1).minimumScaleFactor(0.8)
      Text(done.took).type(13, .medium).foregroundStyle(look.second).lineLimit(1).fixedSize()
    }
    .frame(height: 20)
    .accessibilityElement(children: .combine)
  }
}

/** The bar at the foot, hot as far as a workout's sets are done. */
struct Heat: View {
  let look: Look
  let share: Double

  var body: some View {
    GeometryReader { space in
      ZStack(alignment: .leading) {
        Rectangle().fill(look.faint)
        UnevenRoundedRectangle(bottomTrailingRadius: 2, topTrailingRadius: 2)
          .fill(look.hot).frame(width: space.size.width * share).shadow(color: look.hot, radius: 5).widgetAccentable()
      }
    }
    .frame(height: 3)
    .accessibilityHidden(true)
  }
}

/** Reaching a day's goal. */
struct Tick: View {
  let look: Look
  var body: some View { Image(systemName: "checkmark").font(.system(size: 10, weight: .heavy)).foregroundStyle(look.accent).widgetAccentable() }
}

/** A link to the app; one that starts a workout takes the key only the app's own widgets have. */
func link(_ url: String) -> URL {
  var link = URL(string: url) ?? URL(string: "dailygoals://")!
  if link.host() == "start" { link.append(queryItems: [URLQueryItem(name: "key", value: HomeKeeper.startKey())]) }
  return link
}

/** A moment a widget's drawn for, and what's known then. */
struct Moment: TimelineEntry {
  let date: Date
  let home: Home?
  /** The workout under way. */
  let card: CardMemory?

  var now: Millis { Millis(date.timeIntervalSince1970 * 1000) }
  var day: HomeDay? { home?.day(at: now) }
}

/** The day as it is, and as it will be from each of the next two midnights: iOS asks again after those. */
struct Days: TimelineProvider {
  func placeholder(in context: Context) -> Moment { Moment(date: .now, home: nil, card: nil) }

  func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
    completion(Moment(date: .now, home: HomeKeeper.read(), card: CardKeeper.last()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
    let (home, card) = (HomeKeeper.read(), CardKeeper.last())
    let today = Calendar.current.startOfDay(for: .now)
    let midnights = (1...3).compactMap { Calendar.current.date(byAdding: .day, value: $0, to: today) }
    let dates = [.now] + midnights.dropLast()
    completion(Timeline(entries: dates.map { Moment(date: $0, home: home, card: card) }, policy: .after(midnights.last ?? .now + 86_400)))
  }
}
