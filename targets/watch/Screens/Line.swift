import SwiftUI

/** Points a second a long name slides at, how long it rests at its start first, to be read from the beginning, and the gap before it comes round. */
private let SPEED = 30.0
private let PAUSE = 1.5
private let GAP = 24.0

/**
 * One line of words with this much room. Too long for it, they're set down to `least` of their size;
 * longer still, they stand cut, fading at their end, once they've slid past to be read whole.
 */
struct Line: View {
  let size: Double
  let room: Double
  let least: Double
  let alignment: Alignment
  let words: (Double) -> Text

  init(_ size: Double, room: Double, least: Double = 0.93, _ alignment: Alignment = .center, _ words: @escaping (Double) -> Text) {
    self.size = size
    self.room = room
    self.least = least
    self.alignment = alignment
    self.words = words
  }

  var body: some View {
    ViewThatFits(in: .horizontal) {
      ForEach(0..<8) { words(size * (1 - (1 - least) * Double($0) / 7)).lineLimit(1) }
      Slide(words: words(size * least))
    }
    .frame(width: pt(room), alignment: alignment)
  }
}

/** Slides past once each time it's shown, and never with Reduce Motion or on the always-on display. */
private struct Slide: View {
  let words: Text
  @State private var full = 0.0
  @State private var gone = false
  @Environment(\.isLuminanceReduced) private var dim
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    let slides = full > 0 && !dim && !reduceMotion
    // As wide as it's given. The words, and themselves again behind them, are drawn over it.
    Color.clear
      .overlay(alignment: .leading) {
        HStack(spacing: pt(GAP)) {
          words.onGeometryChange(for: Double.self) { $0.size.width } action: { full = $0 }
          words.accessibilityHidden(true)
        }
        .lineLimit(1)
        .fixedSize()
        .offset(x: gone ? -full - pt(GAP) : 0)
      }
      .mask {
        LinearGradient(stops: [.init(color: .black, location: 0.84), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing)
      }
      .task(id: slides) {
        guard slides, (try? await Task.sleep(for: .seconds(PAUSE))) != nil else { return }
        let time = (full + pt(GAP)) / pt(SPEED)
        withAnimation(.linear(duration: time)) { gone = true }
        try? await Task.sleep(for: .seconds(time))
        // The second is where the first began, so this isn't seen.
        gone = false
      }
  }
}
