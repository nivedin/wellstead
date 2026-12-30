import SwiftUI

/** A set's numbers, in the order they're read. */
typealias Numbers = [(field: Field, dial: Dial)]

/** Slows into a number as a wheel does, over this many seconds. */
private func settling(_ seconds: Double) -> Animation { .timingCurve(0.25, 1, 0.5, 1, duration: seconds) }

/** Keeps up with a hand, and smooth between what's heard of it. */
private let following = Animation.smooth(duration: 0.12)

/** How long a flick runs on at the speed it was let go, in seconds. */
private let RUNS_ON = 0.26

/** The furthest a change is rolled through whole. From further off it comes in from one number away. */
private let FAR = 12.0

/** How far a dial gives at its end, where there's no number to turn to. */
private let GIVE = 0.3

/**
 * A finger moving on the workout's pages. The pages listen for it, as they lose a quick sideways swipe
 * to anything on them that does, and the dials take one that goes up or down on them from here.
 */
@Observable
final class Touch {
  var drag: DragGesture.Value?
  /** Whether a dial has it, and the pages stay where they are. */
  var turns = false
}

/**
 * A set's numbers, each on its wheel, with one band across the front of them. The white one is the
 * crown's, and a tap gives it the other. A finger turns either, up and down: sideways, it turns the page.
 */
struct Dials: View {
  /** The set they're of. */
  let set: String
  let numbers: Numbers
  let chosen: Field
  /** A timed set still to do, which leaves room beside its seconds for the stopwatch's button. */
  let timed: Bool
  let unit: String
  /** Whether their page is the one showing, so the crown is theirs. */
  let active: Bool
  let onChoose: (Field) -> Void
  /** Turned to this place on a number's dial, counted from the dial's first. */
  let onTurn: (Field, Int) -> Void

  /** A dial in a hand's hold, or rolling on from it: `at` a place, which may be between two, with the set holding the number at `place`. */
  private struct Held {
    var field: Field
    var at: Double
    var place: Int
  }

  /** A finger turning a dial: whose, from where, and how many places a second it was going when it last moved. One that isn't the dials' has no `field`. */
  private struct Finger {
    var field: Field?
    var from = 0.0
    var speed = 0.0
    var moved = Date()
  }

  @State private var held: Held?
  @State private var finger: Finger?
  @State private var rolling: Task<Void, Never>?
  @FocusState private var focused: Bool
  @Environment(Touch.self) private var touch
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    let place = place(chosen)
    ZStack(alignment: .top) {
      Band(numbers: numbers, timed: timed, unit: unit)
      ForEach(numbers, id: \.field) { each in
        Reel(
          dial: each.dial,
          held: held?.field == each.field ? held?.at : nil,
          lit: each.field == chosen,
          stand: Stand(each.field, of: numbers.count, timed: timed, unit)
        )
      }
      HStack(spacing: 0) {
        ForEach(numbers, id: \.field) { each in
          grip(each.field, each.dial).frame(width: each.field == .weight ? screen.times : nil)
        }
      }
      .frame(width: reach.width, height: reach.height)
      // The pages give way to a drag that starts before theirs. This one can't, until a dial has the finger.
      .gesture(DragGesture(minimumDistance: touch.turns ? 0 : 1000))
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.top, reach.minY)
    }
    .focusable()
    .focused($focused)
    .focusEffectDisabled()
    .digitalCrownRotation(
      // It ticks at each number by itself. Where it has turned to is heard in `onChange`, between two numbers too.
      detent: Binding(get: { Double(place) }, set: { _ in }),
      from: 0,
      // Far past any number, but no further: the system makes a notch for each place there is, every time.
      through: Double((place / 1000 + 2) * 1000),
      by: 1,
      sensitivity: .medium,
      isContinuous: false,
      isHapticFeedbackEnabled: true,
      onChange: {
        rolling?.cancel()
        hold(chosen, at: $0.offset, place: Int($0.offset.rounded()), ticks: false)
      },
      onIdle: { held = nil }
    )
    // The system's own mark of how far it's turned, which the numbers say.
    .scrollIndicators(.never)
    .onAppear { focused = active }
    // Taken back if something else took it while this page shows.
    .onChange(of: focused) { _, now in if active && !now { focused = true } }
    .onChange(of: active) { _, now in
      focused = now
      if !now { stop() }
    }
    .onChange(of: touch.drag) { _, drag in if let drag { move(drag) } else { letGo() } }
    // Another set's, or changed by something else as it turned, the number is no longer the hand's.
    .onChange(of: set) { stop() }
    .onChange(of: held.map { self.place($0.field) }) { _, now in if now != held?.place { stop() } }
    .onDisappear { stop() }
  }

  /** Where a touch is the dials': down to the heart rate, and as far up. */
  private var reach: CGRect {
    let half = screen.rate - screen.middle - pt(2)
    return CGRect(x: 0, y: screen.middle - half, width: timed ? screen.play - pt(7) : screen.wide, height: 2 * half)
  }

  private func hold(_ field: Field, at: Double, place: Int, ticks: Bool = true) {
    let last = held?.field == field ? held!.place : self.place(field)
    held = Held(field: field, at: at, place: place)
    guard place != last else { return }
    if ticks { Haptics.tap() }
    onTurn(field, place)
  }

  private func stop() {
    rolling?.cancel()
    held = nil
  }

  /** A dial follows the finger, and the number in front is the set's. */
  private func move(_ drag: DragGesture.Value) {
    // As far as the next number is, so it stays under the finger.
    let apart = pt(screen.page.wheel.radius * sin(screen.page.wheel.degrees * .pi / 180))
    if finger == nil {
      guard active, reach.contains(drag.startLocation), abs(drag.translation.height) > abs(drag.translation.width) else {
        finger = Finger()
        return
      }
      let field = numbers.count > 1 && drag.startLocation.x > screen.times ? Field.reps : numbers[0].field
      rolling?.cancel()
      finger = Finger(field: field, from: held?.field == field ? held!.at : Double(place(field)))
      touch.turns = true
      onChoose(field)
    }
    guard let field = finger?.field, let from = finger?.from else { return }
    finger?.speed = -drag.velocity.height / apart
    finger?.moved = Date()
    let at = max(from - drag.translation.height / apart, -GIVE)
    hold(field, at: at, place: max(Int(at.rounded()), 0))
  }

  /** It runs on from where it's let go, and stops at a number. The set has that one at once. */
  private func letGo() {
    touch.turns = false
    defer { finger = nil }
    guard let finger, let field = finger.field, let from = held?.at else { return }
    // One that's stopped before it lifts sets nothing off.
    let speed = -finger.moved.timeIntervalSinceNow < 0.08 ? finger.speed : 0
    let to = max((from + speed * RUNS_ON).rounded(), 0)
    let far = abs(to - from)
    let rolls = far >= 1 && !reduceMotion
    hold(field, at: from, place: Int(to), ticks: !rolls)
    guard rolls else { return held = nil }
    let seconds = min(0.17 + 0.06 * far, 0.9)
    let start = Date()
    rolling = Task {
      var front = from.rounded()
      while !Task.isCancelled {
        let on = min(-start.timeIntervalSinceNow / seconds, 1)
        let at = to + (from - to) * pow(1 - on, 4)
        if at.rounded() != front {
          front = at.rounded()
          Haptics.tap()
        }
        if on == 1 { return held = nil }
        held?.at = at
        try? await Task.sleep(for: .milliseconds(16))
      }
    }
  }

  /** The place of a number on its dial, counted from the dial's first. */
  private func place(_ field: Field) -> Int { -(numbers.first { $0.field == field }?.dial.first ?? 0) }

  /** A dial's side of the page. A tap gives it the crown. */
  private func grip(_ field: Field, _ dial: Dial) -> some View {
    let name = field == .weight ? "Weight" : field == .reps ? "Reps" : "Seconds"
    let shown = dial.at(0) ?? ""
    return Color.clear
      .contentShape(Rectangle())
      .onTapGesture { onChoose(field) }
      .accessibilityElement()
      .accessibilityLabel(name)
      .accessibilityValue(field == .weight ? "\(shown) \(unit)" : shown)
      .accessibilityAddTraits(field == chosen ? .isSelected : [])
      .accessibilityAdjustableAction { onTurn(field, max(place(field) + ($0 == .increment ? 1 : -1), 0)) }
  }
}

/** The same numbers alone, in the same places, for the always-on display. */
struct StillNumbers: View {
  let numbers: Numbers
  let unit: String

  var body: some View {
    Glass { context in
      for (field, dial) in numbers {
        let stand = Stand(field, of: numbers.count, timed: false, unit)
        let word = dial.at(0)!
        context.number(word, screen.page.wheel.place(0, word.count)!, stand, .asleep, .regular)
      }
      context.beside(numbers, timed: false, unit, .asleepDim)
    }
  }
}

/** Where a dial's numbers stand on the page: they end at `x`, before what they're counted in, or `begin` there. */
private struct Stand {
  var x: Double
  var begin = false
  var unit: String?

  init(_ field: Field, of fields: Int, timed: Bool, _ unit: String) {
    let page = screen.page
    switch field {
    case .weight:
      x = page.weight
      self.unit = unit
    case .seconds:
      x = timed ? page.seconds : page.alone
      self.unit = "sec"
    case .reps where fields == 1:
      x = page.alone
      self.unit = "reps"
    case .reps:
      x = page.reps
      begin = true
    }
  }
}

/** Something drawn as large as the wheels, in the page's points, down from the middle of the band. */
private struct Glass: View {
  let draw: (inout GraphicsContext) -> Void

  var body: some View {
    let page = screen.page
    let half = page.wheel.radius + 6
    Canvas { context, size in
      context.scaleBy(x: screen.scale, y: screen.scale)
      context.translateBy(x: 0, y: half)
      draw(&context)
    }
    .frame(width: screen.wide, height: pt(2 * half))
    .padding(.top, pt(page.middle - half))
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

/** The band, and what the numbers in it are counted in. */
private struct Band: View {
  let numbers: Numbers
  let timed: Bool
  let unit: String

  var body: some View {
    Glass { context in
      let page = screen.page
      let to = timed ? page.play - 7 : page.wide - page.edge
      let band = CGRect(x: page.edge, y: -page.band / 2, width: to - page.edge, height: page.band)
      context.fill(Path(roundedRect: band, cornerRadius: page.band / 2), with: .color(.white.opacity(0.1)))
      context.beside(numbers, timed: timed, unit, Color(hex: "#99EBEBF5"))
    }
  }
}

/** One wheel. Under a hand it leans to the nearer number, and a change from elsewhere rolls it there. */
private struct Reel: View {
  let dial: Dial
  /** Where a hand has it, while one turns it. */
  let held: Double?
  let lit: Bool
  let stand: Stand

  /** What it's still to roll. */
  @State private var roll = 0.0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    Turning(dial: dial, at: held.map(lean) ?? Double(-dial.first) + roll, light: lit ? 1 : 0, stand: stand)
      .animation(.easeOut(duration: 0.18), value: lit)
      .animation(held == nil ? settling(0.19) : following, value: held)
      .onChange(of: dial) { old, new in
        guard held == nil, !reduceMotion else { return }
        let places = old.places(to: new)
        let whole = places.rounded()
        roll = abs(places - whole) < 0.01 && abs(whole) <= FAR ? -whole : places < 0 ? 1 : -1
        withAnimation(settling(0.32)) { roll = 0 }
      }
  }
}

/**
 * A wheel's numbers with the place `at` in front, which may be between two, drawn once under the band,
 * where they light up, and once outside it.
 */
private struct Turning: View, Animatable {
  let dial: Dial
  var at: Double
  var light: Double
  let stand: Stand

  var animatableData: AnimatablePair<Double, Double> {
    get { AnimatablePair(at, light) }
    set {
      at = newValue.first
      light = newValue.second
    }
  }

  var body: some View {
    // How far it's turned from the set's own number.
    let turn = at + Double(dial.first)
    Glass { context in
      let page = screen.page
      let band = Path(CGRect(x: 0, y: -page.band / 2, width: page.wide, height: page.band))
      var inside = context
      inside.clip(to: band)
      var outside = context
      outside.clip(to: band, options: .inverse)
      for places in Int((turn - 2).rounded(.up))...Int((turn + 2).rounded(.down)) {
        guard let word = dial.at(places), let place = page.wheel.place(Double(places) - turn, word.count) else { continue }
        let tall = place.size * HALF_DIGIT * place.tall
        if abs(place.down) - tall < page.band / 2 { inside.number(word, place, stand, .white.opacity(0.62 + 0.38 * light)) }
        if abs(place.down) + tall > page.band / 2 { outside.number(word, place, stand, .white.opacity(place.light * (0.85 + 0.15 * light))) }
      }
    }
  }
}

private extension GraphicsContext {
  /** A number in its place on the wheel, by its own middle. */
  func number(_ word: String, _ place: Placed, _ stand: Stand, _ color: Color, _ weight: Font.Weight = .medium) {
    let big = screen.page.wheel.big
    let text = resolve(Text(word).font(.system(size: big, weight: weight)).monospacedDigit().tracking(big * -0.025).foregroundStyle(color))
    let size = text.measure(in: CGSize(width: 999, height: 999))
    var at = self
    at.translateBy(x: stand.x, y: place.down)
    at.scaleBy(x: place.size / big * place.wide, y: place.size / big * place.tall)
    at.draw(text, at: CGPoint(x: stand.begin ? 0 : -size.width, y: big * HALF_DIGIT - text.firstBaseline(in: size)), anchor: .topLeading)
  }

  /** What each number is counted in, on the same line, and the × between two. */
  func beside(_ numbers: Numbers, timed: Bool, _ unit: String, _ color: Color) {
    let page = screen.page
    func say(_ word: String, _ size: Double, _ weight: Font.Weight, x: Double, baseline: Double, centred: Bool = false) {
      let text = resolve(Text(word).font(.system(size: size, weight: weight)).foregroundStyle(color))
      let box = text.measure(in: CGSize(width: 999, height: 999))
      draw(text, at: CGPoint(x: x - (centred ? box.width / 2 : 0), y: baseline - text.firstBaseline(in: box)), anchor: .topLeading)
    }
    for (field, _) in numbers {
      let stand = Stand(field, of: numbers.count, timed: timed, unit)
      if let unit = stand.unit { say(unit, page.unit, .medium, x: stand.x + page.unit * 0.3, baseline: page.wheel.big * HALF_DIGIT) }
    }
    if numbers.count > 1 { say("×", page.wheel.big * 0.52, .regular, x: page.times, baseline: page.wheel.big * 0.2, centred: true) }
  }
}
