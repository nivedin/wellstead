import SwiftUI

/**
 * A list of plain rows, which the crown scrolls. Its first may be a whole page. Scrolled, the rows go
 * into the dark before they reach the time, and above the page's dots while there are more below.
 */
struct Rows<Content: View>: View {
  var dots = false
  /** A page with a way back has the system's button for it, which hangs lower than the time. */
  var back = false
  @ViewBuilder let content: Content

  @State private var above = false
  @State private var below = true

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) { content }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: [Bool].self) {
          let rows = $0.frame(in: .scrollView)
          return [rows.minY < -1, rows.maxY > screen.size.height + 1]
        } action: {
          (above, below) = ($0[0], $0[1])
        }
    }
    .modifier(PlainEdges())
    .overlay(alignment: .top) {
      dark(to: .bottom, from: screen.corner + pt(back ? 30 : 8)).opacity(above ? 1 : 0)
    }
    .overlay(alignment: .bottom) {
      if dots { dark(to: .top, from: pt(20)).opacity(below ? 1 : 0) }
    }
    .animation(.easeOut(duration: 0.15), value: [above, below])
    .ignoresSafeArea()
  }

  /** Dark this far in from its edge, and then no longer. */
  private func dark(to end: UnitPoint, from solid: CGFloat) -> some View {
    let tall = solid + pt(end == .bottom ? 13 : 24)
    return LinearGradient(
      stops: [.init(color: .black, location: solid / tall), .init(color: .clear, location: 1)],
      startPoint: end == .bottom ? .top : .bottom,
      endPoint: end
    )
    .frame(height: tall)
    .allowsHitTesting(false)
  }
}

/** Without what the system puts behind the time once a list is scrolled, which blurs a picture there. */
private struct PlainEdges: ViewModifier {
  func body(content: Content) -> some View {
    if #available(watchOS 26.0, *) {
      content.scrollEdgeEffectHidden()
    } else {
      content.toolbarBackground(.hidden, for: .navigationBar)
    }
  }
}

/** How far in from the edge a list's rows are. */
var side: CGFloat { screen.pad + pt(2) }

extension Text {
  /** A row's name, and what's said under it, as large as the system's text size asks. */
  func rowName() -> Text { font(.headline).tracking(-0.35) }
  func rowAbout() -> Text { font(.footnote.weight(.medium)).tracking(-0.1) }
}

extension View {
  /** A row as wide as the screen, high enough for a finger. Its words may run nearer the edge on the right, where nothing lines up. */
  func row() -> some View {
    frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .padding(.leading, side)
      .padding(.trailing, pt(6))
      .contentShape(Rectangle())
  }
}

/** What the rows under it are. */
struct Head: View {
  let words: String

  init(_ words: String) { self.words = words }

  var body: some View {
    Text(words)
      .font(.footnote.weight(.semibold))
      .foregroundStyle(Color.dim)
      .padding(.top, 14)
      .padding(.bottom, 2)
      .padding(.horizontal, side)
      .accessibilityAddTraits(.isHeader)
  }
}

/** A row to press: a name, and what's under it, quieter. */
struct Row: View {
  let name: String
  let about: [String]
  let action: () -> Void

  init(_ name: String, _ about: String..., action: @escaping () -> Void) {
    self.name = name
    self.about = about.filter { !$0.isEmpty }
    self.action = action
  }

  var body: some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 0) {
        Text(name).rowName()
        ForEach(about, id: \.self) { Text($0).rowAbout().foregroundStyle(Color.dim) }
      }
      .lineLimit(2)
      .multilineTextAlignment(.leading)
      .padding(.vertical, 6)
      .row()
    }
    .buttonStyle(Pressable())
  }
}
