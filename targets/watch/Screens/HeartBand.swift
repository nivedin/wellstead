import SwiftUI

// Heart rate's own red, kept apart from every accent so it never reads as one: the phone's dark
// `heart`, `heartHot` and `heartDeep`, and Wear's `HeartRed`, `HeartHot` and `HeartDeep`.
private let RED = Color(hex: "#FF453A")
private let HOT = Color(hex: "#FF6B6B")
private let DEEP = Color(hex: "#E3172E")

/** The newest reading and the line up to it, while there's a live one. */
private struct LiveHeart: Equatable {
  var bpm: Int
  var window: [Beat]
}

/**
 * The last two minutes of the heart behind the page, two minutes ago out of sight in the dark at the
 * left and now a dot at the right, and the rate in front. It fades in as readings come, and out once
 * the newest is no longer live (`QUIET`). On a rest it says its highest and lowest too.
 */
struct HeartBand: View {
  let resting: Bool
  private let heart = Session.shared.heart

  @State private var now = millis(Date())
  /** The last one shown, kept while it fades. */
  @State private var last: LiveHeart?

  var body: some View {
    let live = heart.latest.flatMap { latest in
      liveHeart(latest, now).map { LiveHeart(bpm: $0.bpm, window: liveLine(heart.beats, latest)) }
    }
    ZStack(alignment: .top) {
      if let shown = live ?? last {
        HeartLine(beats: shown.window, look: resting ? .rest : .set)
        Rate(bpm: shown.bpm, resting: resting)
      }
    }
    .opacity(live == nil ? 0 : 1)
    .animation(.easeOut(duration: 0.18), value: live == nil)
    .allowsHitTesting(false)
    .onChange(of: live, initial: true) { _, now in if let now { last = now } }
    .task(id: heart.latest) {
      now = millis(Date())
      guard let latest = heart.latest else { return }
      let wait = latest.at + QUIET - now + 1
      if wait > 0 { try? await Task.sleep(for: .milliseconds(wait)) }
      if !Task.isCancelled { now = millis(Date()) }
    }
  }
}

/** The rate, in front of the line. */
private struct Rate: View {
  let bpm: Int
  let resting: Bool

  var body: some View {
    let size = resting ? screen.page.restRateSize : screen.page.rateSize
    HStack(alignment: .firstTextBaseline, spacing: pt(size * 0.26)) {
      Image(systemName: "heart.fill")
        .font(.system(size: pt(size * 0.8), weight: .semibold))
        .foregroundStyle(LinearGradient(stops: [.init(color: HOT, location: 0), .init(color: RED, location: 0.55), .init(color: DEEP, location: 1)], startPoint: .top, endPoint: .bottom))
        .shadow(color: RED.opacity(0.5), radius: pt(size * 0.25))
      Text("\(bpm)").type(size, .semibold).halo()
      if resting { Text("BPM").type(size * 0.74).foregroundStyle(Color.dim).halo() }
    }
    .line(size + 3)
    .padding(.top, resting ? screen.restRate : screen.rate)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Heart rate, \(bpm) beats per minute")
  }
}

/** Where the heart's line is on a page and how much `light` it throws on the ground under it. It gives way round the rate. */
private struct Look {
  let place: HeartPlace
  let light: Double
  let rate: Double
  let size: Double
  /** How far to each side of the rate the line is gone. */
  let clear: Double
  /** Whether its highest and lowest are said. */
  let ends: Bool

  static let set = Look(
    place: screen.page.heart, light: 0.25, rate: screen.page.rate, size: screen.page.rateSize,
    clear: screen.page.rateSize * 2.35, ends: false
  )
  static let rest = Look(
    place: screen.page.restHeart, light: 0.3, rate: screen.page.restRate, size: screen.page.restRateSize,
    clear: screen.page.restRateSize * 3.1, ends: true
  )
}

/** A whole page drawn on, in the page's points. */
private struct Glass: View {
  let draw: (GraphicsContext) -> Void

  var body: some View {
    Canvas { context, _ in
      context.scaleBy(x: screen.scale, y: screen.scale)
      draw(context)
    }
    .accessibilityHidden(true)
    .allowsHitTesting(false)
  }
}

private struct HeartLine: View {
  let beats: [Beat]
  let look: Look

  var body: some View {
    Glass { context in
      let stretches = stretches(look.place.lines(beats, until: beats.last!.at))
      context.drawLayer { band in
        for stretch in stretches {
          stretch.ground(look, in: band)
          stretch.draw(in: band, light: 0.8, wide: 1.6)
        }
        band.clear(round: CGPoint(x: screen.page.wide / 2, y: look.rate + look.size * 0.62), wide: look.clear, tall: look.size)
      }
      let now = stretches.last!.line.last!.point
      context.fill(Path(circle: now, 5.5), with: .color(RED.opacity(0.2)))
      context.fill(Path(circle: now, 2.3), with: .color(HOT))
      if look.ends { context.ends(beats, look) }
    }
  }
}

/** The line alone, dim, with the heart's outline on it: a rate said here could be a minute old. */
struct StillHeart: View {
  let beats: [Beat]

  var body: some View {
    Glass { context in
      let page = screen.page
      let stretches = stretches(page.still.lines(beats, until: beats.last!.at))
      let middle = page.wide / 2
      let under = stretches.first { middle <= $0.to } ?? stretches.last!
      let heart = CGPoint(x: middle, y: heightAt(middle, under.line))
      context.drawLayer { line in
        for stretch in stretches { stretch.draw(in: line, light: 0.64, wide: 1.4) }
        line.clear(round: heart, wide: page.rateSize * 0.95, tall: page.rateSize * 0.95)
      }
      let sign = Text(Image(systemName: "heart")).font(.system(size: page.rateSize * 0.74, weight: .semibold))
      context.draw(sign.foregroundStyle(RED.opacity(0.7)), at: heart)
    }
  }
}

// MARK: - Drawing

private extension Point {
  var point: CGPoint { CGPoint(x: x, y: y) }
}

private extension Path {
  init(circle middle: CGPoint, _ radius: Double) {
    self.init(ellipseIn: CGRect(x: middle.x - radius, y: middle.y - radius, width: 2 * radius, height: 2 * radius))
  }
}

/** How much of its light the line has across the page, which is dark where it's two minutes old. */
private let ACROSS = [(0.02, 0.0), (0.24, 0.46), (0.6, 0.86), (0.8, 1.0), (1.0, 1.0)]

/** What's there at `x` of points joined by straight lines. */
private func between(_ points: [(Double, Double)], at x: Double) -> Double {
  guard let next = points.firstIndex(where: { $0.0 >= x }) else { return points.last!.1 }
  if next == 0 { return points[0].1 }
  let ((from, a), (to, b)) = (points[next - 1], points[next])
  return a + (b - a) * (x - from) / (to - from)
}

private func stretches(_ lines: [[Point]]) -> [Stretch] {
  lines.enumerated().map { Stretch(line: $1, newest: $0 == lines.count - 1) }
}

/** An unbroken stretch of the line. It comes out of the dark where it starts, and goes back into it where the readings stop. */
private struct Stretch {
  let line: [Point]
  let newest: Bool

  var from: Double { line.first!.x }
  var to: Double { line.last!.x }

  /** Its colour along it, with this much `light` where `across` has it all. */
  private func along(_ across: [(Double, Double)], _ light: Double) -> GraphicsContext.Shading {
    let edge = min(22, (to - from) * 0.4)
    let stops = (0...STOPS).map { i in
      let at = Double(i) / Double(STOPS)
      let x = from + (to - from) * at
      let start = min((x - from) / edge, 1)
      let end = newest ? 1 : min((to - x) / edge, 1)
      return Gradient.Stop(color: RED.opacity(light * between(across, at: x / screen.page.wide) * start * end), location: at)
    }
    return .linearGradient(Gradient(stops: stops), startPoint: CGPoint(x: from, y: 0), endPoint: CGPoint(x: to, y: 0))
  }

  /** A smooth line through its readings. */
  private func path() -> Path {
    let slopes = slopes(line)
    return Path { path in
      path.move(to: line[0].point)
      for (i, (a, b)) in zip(line, line.dropFirst()).enumerated() {
        let third = (b.x - a.x) / 3
        path.addCurve(
          to: b.point,
          control1: CGPoint(x: a.x + third, y: a.y + third * slopes[i]),
          control2: CGPoint(x: b.x - third, y: b.y - third * slopes[i + 1])
        )
      }
    }
  }

  /** A reading with none near it is a dot: nothing is drawn that wasn't measured. */
  func draw(in context: GraphicsContext, light: Double, wide: Double) {
    if line.count > 1 {
      context.stroke(path(), with: along(ACROSS, light), style: StrokeStyle(lineWidth: wide, lineCap: .round, lineJoin: .round))
    } else {
      context.fill(Path(circle: line[0].point, wide), with: .color(RED.opacity(light * between(ACROSS, at: from / screen.page.wide))))
    }
  }

  /** Its light on the ground, which is out again under the newest reading. */
  func ground(_ look: Look, in context: GraphicsContext) {
    guard line.count > 1 else { return }
    let page = screen.page
    var under = path()
    under.addLine(to: CGPoint(x: to, y: page.foot))
    under.addLine(to: CGPoint(x: from, y: page.foot))
    under.closeSubpath()
    let down = Gradient(colors: [1, 0.38, 0].map { RED.opacity(look.light * $0) })
    context.drawLayer { layer in
      layer.fill(under, with: .linearGradient(down, startPoint: CGPoint(x: 0, y: look.place.top), endPoint: CGPoint(x: 0, y: page.foot)))
      layer.blendMode = .destinationIn
      layer.fill(
        Path(CGRect(x: 0, y: 0, width: page.wide, height: page.high)),
        with: along([(0.02, 0), (0.24, 0.46), (0.6, 0.86), (0.7, 0.9), (look.place.right / page.wide, 0)], 1)
      )
    }
  }
}

private let STOPS = 16

private extension GraphicsContext {
  /** Takes away what's there, so the line gives way to what stands in front of it. */
  func clear(round middle: CGPoint, wide: Double, tall: Double) {
    var gap = self
    gap.blendMode = .destinationOut
    gap.translateBy(x: middle.x, y: middle.y)
    gap.scaleBy(x: 1, y: tall / wide)
    let dark = Gradient(stops: [.init(color: .black.opacity(0.9), location: 0.62), .init(color: .clear, location: 1)])
    gap.fill(Path(circle: .zero, wide), with: .radialGradient(dark, center: .zero, startRadius: 0, endRadius: wide))
  }

  /** The highest and the lowest, over the line, both clear of the rate in the middle. The lowest gives way to the highest. */
  func ends(_ beats: [Beat], _ look: Look) {
    let lines = look.place.lines(beats, until: beats.last!.at)
    let points = lines.flatMap { $0 }
    let middle = screen.page.wide / 2
    let clear = look.size * 2.5 + 15
    func place(_ at: Int) -> CGPoint {
      let own = points[at].x
      let x = min(max(own < middle ? min(own, middle - clear) : max(own, middle + clear), 22), look.place.right - 12)
      // It may stand beside its reading, where the line is higher.
      let line = lines.first { x <= $0.last!.x } ?? lines.last!
      return CGPoint(x: x, y: [x - 9, x, x + 9].map { heightAt($0, line) }.min()! - 8.5)
    }
    func say(_ bpm: Int, at place: CGPoint) {
      var dark = self
      dark.addFilter(.shadow(color: .black, radius: 3))
      dark.draw(Text("\(bpm)").font(.system(size: 10.5, weight: .medium)).monospacedDigit().foregroundStyle(.white.opacity(0.56)), at: place)
    }
    let high = beats.map(\.bpm).max()!
    let low = beats.map(\.bpm).min()!
    let top = place(beats.firstIndex { $0.bpm == high }!)
    let bottom = place(beats.lastIndex { $0.bpm == low }!)
    say(high, at: top)
    if low != high, abs(bottom.x - top.x) > 24 || abs(bottom.y - top.y) > 11 { say(low, at: bottom) }
  }
}
