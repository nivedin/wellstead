import SwiftUI

// Heart rate's own red, kept apart from every accent so it never reads as one: the phone's dark
// `heart`, `heartHot` and `heartDeep`, and Wear's `HeartRed`, `HeartHot` and `HeartDeep`.
enum HeartColor {
  static let red = Color(hex: "#FF453A")
  static let hot = Color(hex: "#FF6B6B")
  static let deep = Color(hex: "#E3172E")
}

private func heartDescription(_ bpm: Int) -> String { "Heart rate, \(bpm) beats per minute" }

/** The newest reading and the line up to it, while there's a live one. */
struct LiveHeart: Equatable {
  var bpm: Int
  var window: [Beat]
}

/** What the heart's room is measured with: never drawn. */
private let heldRoom = LiveHeart(bpm: 188, window: [Beat(at: 0, bpm: 188)])

/**
 * The heart rate to show, which goes once the newest reading is `QUIET` old, the twin of Wear's
 * `rememberLiveHeart`, faded in as it arrives and out as it goes. While the workout is measured its
 * room stays without a reading, the widest it takes, so nothing beside it moves as readings come
 * and go. Not measured, there's nothing.
 */
struct HeartReading<Content: View>: View {
  let heart: HeartState
  @ViewBuilder let content: (LiveHeart) -> Content

  @State private var now = millis(Date())
  /** The last one shown, kept while it fades. */
  @State private var last: LiveHeart?

  var body: some View {
    let live = heart.latest.flatMap { latest in
      liveHeart(latest, now).map { LiveHeart(bpm: $0.bpm, window: liveLine(heart.beats, latest)) }
    }
    if heart.measured {
      ZStack {
        content(heldRoom).hidden().accessibilityHidden(true)
        if let shown = live ?? last {
          content(shown).opacity(live == nil ? 0 : 1)
        }
      }
      .animation(.easeOut(duration: 0.15), value: live == nil)
      .onChange(of: live) { _, now in if let now { last = now } }
      .task(id: heart.latest) {
        now = millis(Date())
        guard let latest = heart.latest else { return }
        let wait = latest.at + QUIET - millis(Date()) + 1
        if wait > 0 { try? await Task.sleep(for: .milliseconds(wait)) }
        if !Task.isCancelled { now = millis(Date()) }
      }
    }
  }
}

/** The heart, in heart rate's gradient over a soft glow, or as a dim outline on the always-on display. */
struct HeartGlyph: View {
  let size: CGFloat
  let glow: Double
  var outline = false

  var body: some View {
    if outline {
      Image(systemName: "heart")
        .font(.system(size: size, weight: .bold))
        .foregroundStyle(HeartColor.red.opacity(0.55))
    } else {
      Image(systemName: "heart.fill")
        .font(.system(size: size, weight: .bold))
        .foregroundStyle(LinearGradient(colors: [HeartColor.hot, HeartColor.red, HeartColor.deep], startPoint: .top, endPoint: .bottom))
        .shadow(color: HeartColor.red.opacity(glow), radius: size * 0.3)
    }
  }
}

/** W1: the BPM and the last two minutes, beside the set's place. On a small screen beside a rest, without the line. */
struct HeartPill: View {
  let heart: LiveHeart
  let compact: Bool
  let line: Bool
  var dim = false

  var body: some View {
    let inset: CGFloat = compact ? 6 : 7
    HStack(spacing: compact ? 3.5 : 4) {
      HeartGlyph(size: compact ? 9.5 : 10.5, glow: 0.55, outline: dim)
      // Minute-old numbers would read as live on the dimmed screen: the line stays, dim.
      if !dim {
        Text("\(heart.bpm)")
          .font(.system(size: compact ? 13.5 : 15, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(.white)
          .lineLimit(1)
          .fixedSize()
      }
      if line {
        HeartLine(
          beats: heart.window,
          until: heart.window.last?.at ?? 0,
          color: dim ? HeartColor.red.opacity(0.5) : HeartColor.red,
          width: 1.6,
          fade: 0.8,
          insets: EdgeInsets(top: 3, leading: 0, bottom: 1.5, trailing: 3),
          fill: dim ? 0 : 0.75,
          dot: dim ? 0 : 2,
          halo: 4.5
        )
        .frame(width: compact ? 27 : 34, height: compact ? 13 : 15)
      }
    }
    .padding(.leading, inset)
    .padding(.trailing, line ? inset - 2 : inset)
    .frame(height: compact ? 20 : 23)
    .background {
      if !dim {
        Capsule().fill(LinearGradient(colors: [Color(hex: "#4A1018"), Color(hex: "#22070A")], startPoint: .leading, endPoint: .trailing))
      }
    }
    .overlay(Capsule().strokeBorder(dim ? Color.white.opacity(0.12) : HeartColor.red.opacity(0.2), lineWidth: 0.5))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(dim ? "" : heartDescription(heart.bpm))
  }
}

/**
 * W2: the rest page's card, the BPM over the last two minutes with the lowest and highest marked.
 * On the always-on display (W3) the same card is an outline: no number, no fill, no range, so
 * nothing on it reads as live.
 */
struct HeartCard: View {
  let heart: LiveHeart
  let compact: Bool
  var dim = false

  var body: some View {
    let radius: CGFloat = compact ? 14 : 16
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        HeartGlyph(size: compact ? 13 : 16, glow: 0.85, outline: dim)
        if !dim {
          Text("\(heart.bpm)")
            .font(.system(size: compact ? 21 : 25, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(.white)
          Text("BPM")
            .font(.system(size: compact ? 10.5 : 11.5, weight: .semibold))
            .foregroundStyle(.white.opacity(0.6))
        }
        Spacer(minLength: 0)
      }
      .lineLimit(1)
      .frame(height: compact ? 24 : 28)
      HeartLine(
        beats: heart.window,
        until: heart.window.last?.at ?? 0,
        color: dim ? HeartColor.red.opacity(0.5) : HeartColor.red,
        width: dim ? 1.2 : 2,
        fade: dim ? 0.5 : 0.6,
        insets: EdgeInsets(top: 3, leading: 0, bottom: 3, trailing: 4),
        fill: dim ? 0 : 0.75,
        dot: dim ? 0 : 2.7,
        halo: 8,
        guides: .white.opacity(dim ? 0.14 : 0.32),
        labels: dim ? nil : .white.opacity(0.6),
        paper: dim ? nil : (compact ? 5 : 6)
      )
      .frame(height: compact ? 24 : 26)
    }
    .padding(.horizontal, compact ? 9 : 11)
    .padding(.top, compact ? 4 : 5)
    .padding(.bottom, 6)
    .background {
      if !dim {
        ZStack {
          LinearGradient(
            colors: [Color(hex: "#45101A"), Color(hex: "#1E0609"), Color(hex: "#120406")],
            startPoint: .top,
            endPoint: .bottom
          )
          RadialGradient(
            colors: [HeartColor.red.opacity(0.42), .clear],
            center: UnitPoint(x: 0.1, y: 0.18),
            startRadius: 0,
            endRadius: compact ? 58 : 68
          )
        }
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    .overlay(
      RoundedRectangle(cornerRadius: radius, style: .continuous)
        .strokeBorder(dim ? Color.white.opacity(0.12) : HeartColor.red.opacity(0.16), lineWidth: 0.75)
    )
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(dim ? "" : heartDescription(heart.bpm))
  }
}

/**
 * Real readings as straight lines over a red-to-clear area, the older ones fading out, the newest a
 * dot. A gap of more than `LIVE_GAP` is left a gap, and a reading alone is a dot: nothing is drawn
 * that wasn't measured. `until` is the right edge, two minutes after the left. The paper behind is
 * only a grid, never a waveform. The twin of Wear's `HeartLine`.
 */
struct HeartLine: View {
  let beats: [Beat]
  let until: Millis
  var color: Color = HeartColor.red
  let width: CGFloat
  let fade: Double
  let insets: EdgeInsets
  var fill: Double = 0
  var dot: CGFloat = 0
  var halo: CGFloat = 0
  var guides: Color? = nil
  var labels: Color? = nil
  var paper: CGFloat? = nil

  var body: some View {
    Canvas { context, size in
      guard !beats.isEmpty else { return }
      let (lo, hi) = heartScale(beats)
      let low = beats.map(\.bpm).min()!
      let high = beats.map(\.bpm).max()!
      let marks = labels == nil ? [] : Array(Set([high, low])).sorted(by: >)
      let texts = marks.map { bpm in
        (bpm, context.resolve(
          Text("\(bpm)").font(.system(size: 10, weight: .medium, design: .rounded)).monospacedDigit().foregroundStyle(labels ?? .clear)
        ))
      }
      let plot = size.width - (texts.map { $0.1.measure(in: size).width + 5 }.max() ?? 0)
      let right = plot - insets.trailing
      let top = insets.top
      let bottom = size.height - insets.bottom
      let x = { (at: Millis) in right * (1 - CGFloat(until - at) / CGFloat(HEART_WINDOW)) }
      let y = { (bpm: Int) in bottom - (bottom - top) * CGFloat((Double(bpm) - lo) / (hi - lo)) }

      if let paper {
        // Fine squares, every fifth stronger, from the right edge, so the newest reading sits on a line.
        var line = 0
        var at = plot
        while at >= 0 {
          var path = Path()
          path.move(to: CGPoint(x: at, y: 0))
          path.addLine(to: CGPoint(x: at, y: size.height))
          context.stroke(path, with: .color(HeartColor.red.opacity(line % 5 == 0 ? 0.22 : 0.1)), lineWidth: 0.5)
          at -= paper
          line += 1
        }
        line = 0
        at = size.height
        while at >= 0 {
          var path = Path()
          path.move(to: CGPoint(x: 0, y: at))
          path.addLine(to: CGPoint(x: plot, y: at))
          context.stroke(path, with: .color(HeartColor.red.opacity(line % 5 == 0 ? 0.22 : 0.1)), lineWidth: 0.5)
          at -= paper
          line += 1
        }
      }
      if let guides {
        for bpm in Set([high, low]) {
          var path = Path()
          path.move(to: CGPoint(x: 0, y: y(bpm)))
          path.addLine(to: CGPoint(x: plot, y: y(bpm)))
          context.stroke(path, with: .color(guides), style: StrokeStyle(lineWidth: 0.8, lineCap: .round, dash: [0.1, 3.2]))
        }
      }
      for (bpm, text) in texts {
        let height = text.measure(in: size).height
        let place = min(max(y(bpm) - height / 2, 0), size.height - height)
        context.draw(text, at: CGPoint(x: size.width, y: place), anchor: .topTrailing)
      }

      // The line and its area on a layer of their own, which the fade then clears from the left.
      context.drawLayer { layer in
        for run in heartRuns(beats, gap: LIVE_GAP) {
          let points = run.map { CGPoint(x: x($0.at), y: y($0.bpm)) }
          if points.count == 1 {
            layer.fill(Path(ellipseIn: CGRect(x: points[0].x - width, y: points[0].y - width, width: width * 2, height: width * 2)), with: .color(color))
            continue
          }
          var path = Path()
          path.addLines(points)
          if fill > 0 {
            var area = Path()
            area.move(to: CGPoint(x: points[0].x, y: size.height))
            area.addLines(points)
            area.addLine(to: CGPoint(x: points.last!.x, y: size.height))
            area.closeSubpath()
            layer.fill(
              area,
              with: .linearGradient(
                Gradient(colors: [color.opacity(fill), color.opacity(fill * 0.35), color.opacity(0)]),
                startPoint: CGPoint(x: 0, y: points.map(\.y).min()!),
                endPoint: CGPoint(x: 0, y: size.height)
              )
            )
          }
          layer.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
        }
        if fade > 0 {
          layer.blendMode = .destinationOut
          layer.fill(
            Path(CGRect(origin: .zero, size: size)),
            with: .linearGradient(
              Gradient(stops: [.init(color: .black.opacity(fade), location: 0), .init(color: .black.opacity(0), location: 0.6)]),
              startPoint: .zero,
              endPoint: CGPoint(x: size.width, y: 0)
            )
          )
        }
      }

      if dot > 0, let newest = beats.last {
        // A solid dot with a thin bright rim, not a ring: a ring reads as a target at wrist size.
        let center = CGPoint(x: x(newest.at), y: y(newest.bpm))
        if halo > 0 {
          context.fill(
            Path(ellipseIn: CGRect(x: center.x - halo, y: center.y - halo, width: halo * 2, height: halo * 2)),
            with: .radialGradient(
              Gradient(colors: [color.opacity(0.6), color.opacity(0)]),
              center: center,
              startRadius: dot * 0.6,
              endRadius: halo
            )
          )
        }
        context.fill(Path(ellipseIn: CGRect(x: center.x - dot, y: center.y - dot, width: dot * 2, height: dot * 2)), with: .color(.white))
        let rim = dot * 0.7
        context.fill(Path(ellipseIn: CGRect(x: center.x - rim, y: center.y - rim, width: rim * 2, height: rim * 2)), with: .color(color))
      }
    }
    .accessibilityHidden(true)
  }
}
