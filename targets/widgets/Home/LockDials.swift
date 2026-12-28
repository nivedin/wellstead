import SwiftUI
import WidgetKit

/** A round one on the Lock Screen, which iOS draws in one colour: a number, and what's round it, drawn 72 across for however much room there is. */
struct Dial<Round: View>: View {
  let big: String
  let small: String
  var drop: CGFloat = 0
  @ViewBuilder let round: Round

  var body: some View {
    GeometryReader { space in
      let side = min(space.size.width, space.size.height)
      ZStack {
        AccessoryWidgetBackground()
        ZStack { round }.frame(width: 72, height: 72).scaleEffect(side / 72).frame(width: side, height: side)
        VStack(spacing: 0) {
          Text(big).type(side * 0.34, .bold, tight: 0.02).line(side * 0.36, least: 0.6)
          Text(small).type(11, .semibold).foregroundStyle(.white.opacity(0.8)).line(11)
        }
        .padding(.horizontal, side / 6)
        .offset(y: drop)
      }
      .frame(width: space.size.width, height: space.size.height)
    }
    .accessibilityElement()
    .containerBackground(.clear, for: .widget)
  }
}

/** A ring in as many parts as there are workouts in the week. */
struct Parts: View {
  let done: Int
  let all: Int

  var body: some View {
    let part = 360.0 / Double(all)
    let gap = all > 1 ? 13.0 : 0
    ForEach(0..<all, id: \.self) { i in
      Arc(from: Double(i) * part + gap / 2, to: Double(i + 1) * part - gap / 2)
        .stroke(.white.opacity(i < done ? 1 : 0.3), lineWidth: 8)
    }
    .padding(6)
  }
}

/** A gauge open at the foot. */
struct Gauge270: View {
  let share: Double

  var body: some View {
    ZStack {
      Arc(from: -135, to: 135).stroke(.white.opacity(0.28), style: StrokeStyle(lineWidth: 7, lineCap: .round))
      if share > 0 { Arc(from: -135, to: -135 + 270 * share).stroke(.white, style: StrokeStyle(lineWidth: 7, lineCap: .round)) }
    }
    .padding(6)
  }
}

/** A plate, its inner ring open where the word is. */
struct Rim: View {
  var body: some View {
    Circle().inset(by: 0.5).strokeBorder(.white, lineWidth: 5)
    Arc(from: -118, to: 118).stroke(.white.opacity(0.35), lineWidth: 1.5).padding(10)
  }
}

/** Part of a circle, clockwise from the top. */
private struct Arc: Shape {
  let from: Double
  let to: Double

  func path(in rect: CGRect) -> Path {
    Path { $0.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: min(rect.width, rect.height) / 2, startAngle: .degrees(from - 90), endAngle: .degrees(to - 90), clockwise: false) }
  }
}
