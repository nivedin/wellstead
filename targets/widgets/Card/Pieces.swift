import SwiftUI

extension Color {
  /** "#RRGGBB". */
  init(hex: String) {
    let value = UInt32(hex.dropFirst(), radix: 16) ?? 0xFFFFFF
    self.init(red: Double(value >> 16 & 0xFF) / 255, green: Double(value >> 8 & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
  }

  static let second = Color.white.opacity(0.64)
}

extension Text {
  /** A line at its size, with the tighter spacing larger type needs. */
  func type(_ size: CGFloat, _ weight: Font.Weight, tight: CGFloat = 0.01) -> Text {
    font(.system(size: size, weight: weight)).tracking(-tight * size)
  }
}

extension View {
  /** One line this high, whatever its type asks for: it only ever shrinks to fit across. */
  func line(_ height: CGFloat, least: CGFloat = 1) -> some View {
    lineLimit(1).minimumScaleFactor(least).fixedSize(horizontal: false, vertical: true).frame(height: height)
  }

  /**
   * Pulses from a tap on any of the buttons until what's shown is drawn again: iOS may have to start the app before it can run
   * the tap. Not for a button's own label, which takes no touches with this in it.
   */
  func answersTaps() -> some View { invalidatableContent() }
}

/** How the bar stands across the card, and the clock on it. */
private let tilt = Angle.degrees(-4.6)

/**
 * The time, lit from below by the hot bar it stands on. It runs by itself: iOS stops a clock whose own ink is a gradient,
 * so the light shows through it. Its frame is as high as its type's size, with its foot a seventh from the bottom.
 */
struct Clock: View {
  let state: WorkoutCard.ContentState
  let size: CGFloat

  private var time: Text {
    state.phase == .held
      ? Text(timerInterval: Date(millis: state.from)...Date(millis: state.from + 24 * 3_600_000), countsDown: false)
      : Text(timerInterval: Date(millis: state.from)...Date(millis: state.to), countsDown: true)
  }

  var body: some View {
    LinearGradient(
      stops: [
        .init(color: Color(hex: state.look.foot), location: 0.12),
        .init(color: Color(hex: state.look.glow), location: 0.42),
        .init(color: .white, location: 0.78),
      ],
      startPoint: .bottom, endPoint: .top
    )
    .frame(height: size)
    .padding(.vertical, 0.1 * size)
    .mask {
      time.type(size, .bold, tight: 0.035).monospacedDigit().multilineTextAlignment(.center)
        .lineLimit(1).minimumScaleFactor(0.5).fixedSize(horizontal: false, vertical: true)
    }
    .padding(.vertical, -0.1 * size)
    .rotationEffect(tilt, anchor: UnitPoint(x: 0.5, y: 0.9))
    .answersTaps()
    .accessibilityElement()
    .accessibilityLabel(time)
  }
}

/**
 * The bar the clock stands on, hot as far out from its middle as there's time left. iOS cools it by itself: the only thing
 * it moves is the length of a progress bar, so two of them, back to back, let the glow through.
 */
struct HotBar: View {
  let state: WorkoutCard.ContentState

  /** Half as wide as it's hot with all of the time left, and how far its light reaches above and below. */
  private static let reach: CGFloat = 236
  private static let light: CGFloat = 48

  var body: some View {
    ZStack {
      Rectangle()
        .fill(LinearGradient(
          stops: [
            .init(color: Color(white: 0.30), location: 0), .init(color: Color(white: 0.92), location: 0.28),
            .init(color: Color(white: 0.62), location: 0.5), .init(color: Color(white: 0.30), location: 0.75),
            .init(color: Color(white: 0.10), location: 1),
          ],
          startPoint: .top, endPoint: .bottom))
        .frame(height: 4.2)
        .mask(LinearGradient(
          stops: [
            .init(color: .white.opacity(0.35), location: 0), .init(color: .white, location: 0.1),
            .init(color: .white.opacity(0.82), location: 0.8), .init(color: .clear, location: 1),
          ],
          startPoint: .leading, endPoint: .trailing))
      // Through it twice, as a progress bar's own track lets a quarter of the light by.
      glow.mask { left }.mask { left }
    }
    .frame(height: 2 * Self.light)
    .rotationEffect(tilt)
    .accessibilityHidden(true)
  }

  /** Hot all along: three bands, brightest inside, in a haze of their own light. */
  private var glow: some View {
    let haze = Color(hex: state.look.haze)
    let falls: [(Double, Double)] = [(0, 0), (0.2, 0.04), (0.34, 0.15), (0.44, 0.42), (0.5, 0.66), (0.56, 0.42), (0.66, 0.15), (0.8, 0.04), (1, 0)]
    return ZStack {
      LinearGradient(stops: falls.map { .init(color: haze.opacity($0.1), location: $0.0) }, startPoint: .top, endPoint: .bottom)
      Color(hex: state.look.rim).frame(height: 4.6)
      Color(hex: state.look.inner).frame(height: 3.3)
      Color(hex: state.look.core).frame(height: 1.9)
    }
  }

  /** Where there's time left, with soft ends. */
  private var left: some View {
    HStack(spacing: -4) {
      side.scaleEffect(x: -1)
      side
    }
    .tint(.white)
    .frame(width: 2 * Self.reach)
    .scaleEffect(y: Self.light)
    .frame(height: 2 * Self.light)
    .blur(radius: 9)
  }

  private var side: some View { Running(from: state.from, to: state.to, down: true).frame(height: 4) }
}

/** A bar that fills or empties by itself between two times. With the clock, it's all that iOS moves without being told anew. */
private struct Running: View {
  let from: Millis
  let to: Millis
  let down: Bool

  var body: some View {
    ProgressView(
      timerInterval: Date(millis: from)...Date(millis: max(to, from + 1)), countsDown: down,
      label: { EmptyView() }, currentValueLabel: { EmptyView() }
    )
    .progressViewStyle(.linear)
    .labelsHidden()
  }
}

extension View {
  /** Out of sight till then, when it's uncovered from the left. */
  func uncovered(at time: Millis) -> some View { through(at: time, down: false) }

  /** In sight only till then. */
  func covered(at time: Millis) -> some View { through(at: time, down: true) }

  private func through(at time: Millis, down: Bool) -> some View {
    let share = GeometryReader { space in
      Running(from: time, to: time + 350, down: down).tint(.white)
        .frame(width: space.size.width + 24, height: 4)
        .scaleEffect(y: space.size.height / 2)
        .position(x: space.size.width / 2, y: space.size.height / 2)
    }
    // Four times over, as the bar's own track lets a quarter of it by.
    return mask { share }.mask { share }.mask { share }.mask { share }
  }
}

/** A light behind what's looked at, fading into the black. */
struct Pool: View {
  let colour: Color
  let radius: CGFloat

  var body: some View {
    RadialGradient(colors: [colour, .clear], center: .center, startRadius: 0, endRadius: radius)
      .frame(width: 2 * radius, height: 2 * radius)
      .accessibilityHidden(true)
  }
}

/** Someone, lit: 152 wide on the Lock Screen's card, fading into its foot. */
struct Someone: View {
  let picture: Drawn
  var width: CGFloat = 152

  @Environment(\.displayScale) private var scale

  var body: some View {
    let size = CGSize(width: width, height: width * 160 / 152)
    let part = width / 152
    if let shown = picture.cut(dark: true, Laid(width: width, top: -14 * part, fade: 87 * part...156 * part), in: size, scale: scale) {
      Image(uiImage: shown).accessibilityHidden(true)
    }
  }
}

/** What there's to do next: white, and the only one. */
struct MainButton: View {
  let set: CardSet
  var height: CGFloat = 38

  var body: some View {
    switch set.does {
    case .log: Button(intent: CardTapIntent(.log, set)) { label(tick: true) }.buttonStyle(.plain)
    case .hold: Button(intent: CardTapIntent(.hold, set)) { label(tick: false) }.buttonStyle(.plain)
    case .open: Link(destination: URL(string: "dailygoals://workout")!) { label(tick: false) }
    }
  }

  private func label(tick: Bool) -> some View {
    HStack(spacing: 7) {
      if tick { Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy)) }
      Text(set.action).type(16, .bold).lineLimit(1).minimumScaleFactor(0.8)
    }
    .foregroundStyle(Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255))
    .padding(.leading, tick ? 16 : 18).padding(.trailing, 18)
    .frame(height: height)
    .background(LinearGradient(colors: [.white, Color(red: 240 / 255, green: 236 / 255, blue: 235 / 255)], startPoint: .top, endPoint: .bottom), in: Capsule())
  }
}

struct QuietButton: View {
  let words: String
  let says: String
  let kind: CardTap.Kind
  let set: CardSet
  let width: CGFloat
  var height: CGFloat = 38

  var body: some View {
    Button(intent: CardTapIntent(kind, set)) {
      Text(words).type(16, .semibold).frame(width: width, height: height).background(.white.opacity(0.16), in: Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(says)
  }
}

/** What can be done with the time that's running. */
struct TimeButtons: View {
  let state: WorkoutCard.ContentState
  var height: CGFloat = 38

  var body: some View {
    HStack(spacing: 8) {
      if state.phase == .held {
        QuietButton(words: "Stop", says: "Stop and Log", kind: .stop, set: state.set, width: 70, height: height)
      } else {
        QuietButton(words: "+15", says: "15 seconds more", kind: .more, set: state.set, width: 54, height: height)
        QuietButton(words: "Skip", says: "Skip Rest", kind: .skip, set: state.set, width: 66, height: height)
      }
    }
  }
}
