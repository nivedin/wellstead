import SwiftUI

/**
 * A name on one line. One too long for it slides past and rests at its start before going again, for
 * as long as the screen is fully on; a name that fits keeps still. On the dimmed screen, with Reduce
 * Motion, or with the app in the background, it stays at its start, cut. The twin of Wear's
 * `basicMarquee` names. Takes the font and colour around it.
 */
struct Marquee: View {
  let text: String
  var alignment: Alignment = .leading

  @Environment(\.isLuminanceReduced) private var dim
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.scenePhase) private var scenePhase
  @State private var room: CGFloat = 0
  @State private var full: CGFloat = 0

  /** Points a second, and the gap before the name comes round again. */
  private let speed: CGFloat = 30
  private let gap: CGFloat = 24
  /** Seconds at its start before each pass. */
  private let pause = 1.5

  var body: some View {
    let overflows = full > room + 0.5 && room > 0
    let slides = overflows && !dim && !reduceMotion && scenePhase == .active
    // Sizes the line: as tall as the text, as wide as it's given.
    Text(text)
      .lineLimit(1)
      .hidden()
      .frame(maxWidth: .infinity, alignment: alignment)
      .overlay(alignment: overflows ? .leading : alignment) {
        Group {
          if slides {
            TimelineView(.animation) { context in
              let travel = full + gap
              let cycle = pause + Double(travel / speed)
              let into = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: cycle)
              let offset = -CGFloat(max(into - pause, 0)) * speed
              HStack(spacing: gap) {
                line
                line
              }
              .offset(x: offset)
            }
            .mask(edges)
          } else {
            Text(text).lineLimit(1)
          }
        }
        .fixedSize(horizontal: slides, vertical: false)
      }
      .clipped()
      .background(
        GeometryReader { box in
          Color.clear
            .onAppear { room = box.size.width }
            .onChange(of: box.size.width) { _, width in room = width }
        }
      )
      .background(
        // The name's own width, measured off screen.
        line.hidden().background(
          GeometryReader { box in
            Color.clear
              .onAppear { full = box.size.width }
              .onChange(of: box.size.width) { _, width in full = width }
          }
        )
      )
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(text)
  }

  private var line: some View {
    Text(text).lineLimit(1).fixedSize()
  }

  /** Faded at both ends while it slides, so it goes and comes rather than being cut. */
  private var edges: some View {
    LinearGradient(
      stops: [
        .init(color: .clear, location: 0),
        .init(color: .black, location: 0.08),
        .init(color: .black, location: 0.92),
        .init(color: .clear, location: 1),
      ],
      startPoint: .leading,
      endPoint: .trailing
    )
  }
}
