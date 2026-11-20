import SwiftUI

// The value's own row. Its neighbours share what's left of the wheel's height.
private let VALUE_ROW: CGFloat = 32

/**
 * A value between its neighbours. The crown turns the chosen one, with a tick at each step, and a
 * tap chooses it. There's no drag, as there is on Wear: every Apple Watch has a crown, and a drag
 * here would keep a sideways swipe on the wheels from turning the page. A value that changes rolls
 * in from the side it came from. The value stays white; the accent on the label and the outline
 * says which wheel the crown turns.
 */
struct Wheel: View {
  let label: String
  let dial: Dial
  let selected: Bool
  let width: CGFloat
  let height: CGFloat
  var focus: FocusState<Field?>.Binding
  let field: Field
  let onSelect: () -> Void
  let onStep: (Bool) -> Void

  @Environment(\.theme) private var theme
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  /** Detents turned since the page opened. Only the difference matters. */
  @State private var crown = 0.0
  @State private var roll: CGFloat = 0

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    // The neighbours fill the wheel exactly, and fade out toward its edges rather than being cut.
    let row = (height - VALUE_ROW) / 2

    VStack(spacing: 1) {
      Text(label)
        .font(.footnote.weight(.semibold))
        .foregroundStyle(selected ? AnyShapeStyle(theme.text) : AnyShapeStyle(.secondary))
      VStack(spacing: 0) {
        neighbour(dial.above ?? "", row, toward: .bottom)
        Text(dial.shown)
          .font(.system(size: size(dial.shown), weight: .bold, design: .rounded))
          .frame(height: VALUE_ROW)
        neighbour(dial.below, row, toward: .top)
      }
      .monospacedDigit()
      .lineLimit(1)
      .offset(y: roll)
      .frame(width: width, height: height)
      .mask(Fade())
      .clipShape(shape)
      .overlay(
        shape.strokeBorder(
          selected ? AnyShapeStyle(theme.text) : AnyShapeStyle(.quaternary),
          lineWidth: selected ? 2 : 1
        )
      )
      .contentShape(shape)
      .focusable()
      .focused(focus, equals: field)
      .focusEffectDisabled()
      .digitalCrownRotation(
        detent: $crown,
        from: -1_000_000,
        through: 1_000_000,
        by: 1,
        sensitivity: .medium,
        isContinuous: false,
        isHapticFeedbackEnabled: true
      )
      // The chosen wheel's accent says where the crown goes.
      .digitalCrownAccessory(.hidden)
      .onChange(of: crown) { old, new in
        let steps = Int((new - old).rounded())
        for _ in 0..<abs(steps) { onStep(steps > 0) }
      }
      .onTapGesture(perform: onSelect)
    }
    .onChange(of: dial.value ?? 0) { old, new in
      guard new != old, !reduceMotion else { return }
      roll = new > old ? row : -row
      withAnimation(.easeOut(duration: 0.12)) { roll = 0 }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .accessibilityValue(dial.shown)
    .accessibilityAdjustableAction { direction in
      onStep(direction == .increment)
    }
  }

  /** A neighbour, drawn against the value and away from the outline. */
  private func neighbour(_ text: String, _ row: CGFloat, toward edge: Alignment) -> some View {
    Text(text)
      .font(.system(size: min(12, row - 1), design: .rounded))
      .foregroundStyle(.secondary)
      .frame(height: row, alignment: edge)
  }

  /** A long weight, like 102.25, comes down in size to stay inside the wheel. */
  private func size(_ shown: String) -> CGFloat {
    shown.count < 5 ? 26 : shown.count == 5 ? 22 : 18
  }
}

/** Clear at the wheel's top and bottom edges, solid across its middle. */
private struct Fade: View {
  var body: some View {
    LinearGradient(
      stops: [
        .init(color: .clear, location: 0),
        .init(color: .black, location: 0.3),
        .init(color: .black, location: 0.7),
        .init(color: .clear, location: 1),
      ],
      startPoint: .top,
      endPoint: .bottom
    )
  }
}
