import SwiftUI
import WatchKit

// What every page is made with: a black stage, white words, one white button, and the plan's accent on
// what's alive. The twin of Wear's `Theme.kt`.

/**
 * The accent the phone's Settings picked, as the plan carries it: `text` is for words and rings, and
 * `fill`, which is deeper, goes behind white words. The defaults are burgundy's, for before the first plan.
 */
struct Theme {
  var fill: Color
  var text: Color
  /** The lines of a lit muscle, which are added to the body's picture and so want more light. */
  var lines: Color

  init(_ plan: Plan?) {
    let deep = plan?.fill ?? "#8C1D40"
    fill = Color(hex: deep)
    text = Color(hex: plan?.text ?? "#E0607E")
    lines = Color(hex: deep, light: 1.4)
  }
}

extension EnvironmentValues {
  private struct ThemeKey: EnvironmentKey {
    static let defaultValue = Theme(nil)
  }

  var theme: Theme {
    get { self[ThemeKey.self] }
    set { self[ThemeKey.self] = newValue }
  }
}

extension Color {
  /** `#RRGGBB` or `#AARRGGBB`, as Android's `parseColor` reads them, with this much more `light`. Anything else is white. */
  init(hex: String, light: Double = 1) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6 || digits.count == 8, let value = UInt64(digits, radix: 16) else {
      self = .white
      return
    }
    let channel = { (shift: UInt64) in Double((value >> shift) & 0xFF) / 255 }
    self.init(
      .sRGB,
      red: min(channel(16) * light, 1),
      green: min(channel(8) * light, 1),
      blue: min(channel(0) * light, 1),
      opacity: digits.count == 8 ? channel(24) : 1
    )
  }

  /** Words that only say more. */
  static let dim = Color.white.opacity(0.6)
  /** A sign that only says there's more behind. */
  static let faint = Color.white.opacity(0.42)
  /** On the always-on display: what's read first, and the rest. */
  static let asleep = Color.white.opacity(0.58)
  static let asleepDim = Color.white.opacity(0.47)

  /** The page's one main button, and what's on it. */
  static let main = Color(hex: "#F2F1F3")
  static let onMain = Color(hex: "#0B0B0C")
  /** The other buttons, the main one when all it does is take something back, and the one that can't be taken back. */
  static let quiet = Color(hex: "#1B1B1E")
  static let undo = Color(hex: "#2B2B2F")
  static let danger = Color(hex: "#C4122B")
}

// MARK: - Measures

/** Where everything is on a page, in points from its top and its left: drawn for a 41mm watch, and for a 46mm one. */
struct Measures {
  var wide, high, pad: Double
  var name, nameSize, about, small: Double

  /** The dials' band, and the wheel behind it. A number ends at its x, before what it's counted in, and reps after a weight begin there. */
  var middle, band, edge, unit: Double
  var wheel: Wheel
  var weight, times, reps, alone, seconds, play, playSize: Double

  /** The heart: its line and the foot of its light, and the rate in front. */
  var heart: HeartPlace
  var foot, rate, rateSize: Double
  /** The wrist down has the line alone, with more room below it. */
  var still: HeartPlace

  var buttons, button, check, gap, dots: Double

  /** A rest: the time left, the set that's next, and its own place for the heart. */
  var clock, clockSize, next: Double
  var restHeart: HeartPlace
  var restRate, restRateSize, skip: Double
  /** With no heart, the time is in a ring. */
  var ring, ringSize, ringClock, ringNext: Double

  /** Home: a workout's name in large type, the main button at the foot, and the app's mark where there's nothing else. */
  var title, titleSize, main, mark: Double

  static let small = Measures(
    wide: 176, high: 215, pad: 12, name: 28, nameSize: 16.5, about: 48, small: 13,
    middle: 104, band: 33, edge: 7.5, unit: 12, wheel: Wheel(radius: 42, degrees: 37.5, big: 29.5, near: 19.5),
    weight: 79.5, times: 105.5, reps: 115, alone: 88.5, seconds: 72.5, play: 132.5, playSize: 36,
    heart: HeartPlace(top: 138, low: 160, right: 170), foot: 196, rate: 144.5, rateSize: 14,
    still: HeartPlace(top: 138, low: 178, right: 170),
    buttons: 163, button: 33, check: 62, gap: 9, dots: 205,
    clock: 26, clockSize: 44, next: 73,
    restHeart: HeartPlace(top: 129, low: 160, right: 170), restRate: 130, restRateSize: 16.5, skip: 167,
    ring: 32, ringSize: 104, ringClock: 38, ringNext: 143,
    title: 91, titleSize: 30, main: 170, mark: 58
  )

  static let large = Measures(
    wide: 208, high: 248, pad: 14, name: 36, nameSize: 18, about: 59, small: 14,
    middle: 122, band: 38, edge: 9, unit: 13.5, wheel: Wheel(radius: 49, degrees: 37, big: 34, near: 22.5),
    weight: 94, times: 124.5, reps: 135.5, alone: 105, seconds: 86, play: 157, playSize: 42,
    heart: HeartPlace(top: 161, low: 186, right: 201), foot: 228, rate: 167, rateSize: 15.5,
    still: HeartPlace(top: 161, low: 206, right: 201),
    buttons: 190, button: 38, check: 72, gap: 9, dots: 239,
    clock: 32, clockSize: 52, next: 90,
    restHeart: HeartPlace(top: 150, low: 186, right: 201), restRate: 150, restRateSize: 18, skip: 196,
    ring: 38, ringSize: 124, ringClock: 45, ringNext: 168,
    title: 109, titleSize: 34, main: 195, mark: 72
  )
}

/** This watch's screen, and the page nearest its size, drawn larger or smaller whole to fill it. */
@dynamicMemberLookup
struct Screen {
  let size = WKInterfaceDevice.current().screenBounds.size
  let page: Measures
  let scale: Double

  init() {
    page = size.height < 230 ? .small : .large
    scale = min(size.width / page.wide, size.height / page.high)
  }

  /** The middle of the system's time, which each size of watch has at a height of its own. What's in the other corner is on its line. */
  var corner: CGFloat {
    let known: [CGFloat: CGFloat] = [197: 15.5, 215: 20.5, 223: 22.5, 224: 19.25, 242: 23.25, 248: 25.75, 251: 27.25, 257: 28.25]
    return known[size.height] ?? size.height * 0.105
  }

  /** One of the page's measures, on this watch. */
  subscript(dynamicMember measure: KeyPath<Measures, Double>) -> CGFloat { page[keyPath: measure] * scale }
}

let screen = Screen()

/** So many of the page's points, on this watch. */
func pt(_ points: Double) -> CGFloat { points * screen.scale }

/** A page laid out to the point, from its top. The system's text size leaves it alone: there's no room for its words to grow into. */
struct Page<Content: View>: View {
  @ViewBuilder let content: Content

  var body: some View {
    ZStack(alignment: .top) { content }
      .frame(width: screen.wide, height: screen.high, alignment: .top)
      .frame(width: screen.size.width, height: screen.size.height, alignment: .top)
  }
}

// MARK: - Words

extension Text {
  /** Type this large. Digits are of one width, so nothing shifts as a number changes. */
  func type(_ size: Double, _ weight: Font.Weight = .medium, spacing: Double = -0.01) -> Text {
    font(.system(size: pt(size), weight: weight)).monospacedDigit().tracking(pt(size) * spacing)
  }
}

extension View {
  /** On one line this high, whatever the type makes room for: what's below comes up to it. */
  func line(_ height: Double) -> some View {
    lineLimit(1).frame(height: pt(height))
  }

  /** Darkens what's behind words, where that's the heart's line. */
  func halo() -> some View { shadow(color: .black, radius: pt(3)) }

  /** Takes touches this far beyond what's drawn, without taking the room: the screen has none to spare, and a finger needs more than it shows. */
  func reaching(leading: Double = 0, top: Double = 0, trailing: Double = 0, bottom: Double = 0) -> some View {
    let reach = EdgeInsets(top: pt(top), leading: pt(leading), bottom: pt(bottom), trailing: pt(trailing))
    let back = EdgeInsets(top: -reach.top, leading: -reach.leading, bottom: -reach.bottom, trailing: -reach.trailing)
    return padding(reach).contentShape(Rectangle()).padding(back)
  }
}

/** An exercise's name, and what it's done with smaller and quieter after it. */
func exerciseName(
  _ name: String, _ size: Double, ink: Color = .white, quiet: Color = .dim, weight: Font.Weight = .semibold
) -> Text {
  let (exercise, equipment) = splitName(name)
  let words = Text(exercise).type(size, weight, spacing: -0.02).foregroundStyle(ink)
  guard let equipment else { return words }
  return Text("\(words)\(Text(" \(equipment)").type(size * 0.86).foregroundStyle(quiet))")
}

// MARK: - Buttons

/** Dims under the finger, at once and briefly: these are pressed many times a workout. */
struct Pressable: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .opacity(configuration.isPressed ? 0.6 : 1)
      .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
  }
}

/** What a button is drawn on, with a sign or a word in it. On the always-on display the white one goes as quiet as the rest. */
struct Pill<Label: View>: View {
  let width: Double
  let height: Double
  var color = Color.quiet
  @ViewBuilder let label: Label
  @Environment(\.isLuminanceReduced) private var dim

  var body: some View {
    let white = color == .main
    label
      .foregroundStyle(dim ? Color.asleep : white ? .onMain : .white)
      .frame(width: pt(width), height: pt(height))
      .background(dim && white ? .quiet : color, in: .capsule)
  }
}

/** A sign, drawn as heavy as the words beside it. */
struct Sign: View {
  let name: String
  let size: Double
  var weight = Font.Weight.bold

  init(_ name: String, _ size: Double, _ weight: Font.Weight = .bold) {
    self.name = name
    self.size = size
    self.weight = weight
  }

  var body: some View { Image(systemName: name).font(.system(size: pt(size), weight: weight)) }
}

/** Which of the workout's two pages this is. */
struct PageDots: View {
  let current: Int

  var body: some View {
    HStack(spacing: pt(4.5)) {
      ForEach(0..<2) { Circle().fill(.white.opacity($0 == current ? 1 : 0.32)).frame(width: pt(5), height: pt(5)) }
    }
    .padding(.top, screen.dots)
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}
