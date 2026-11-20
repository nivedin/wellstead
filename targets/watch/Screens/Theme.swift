import SwiftUI
import WatchKit

/**
 * The accent the phone's Settings picked, as the plan carries it: `fill` behind white, `text` in
 * the accent on black. The defaults are burgundy's, as on Wear, for before the first plan.
 */
struct Theme {
  var fill: Color
  var text: Color

  init(_ plan: Plan?) {
    fill = Color(hex: plan?.fill ?? "#8C1D40")
    text = Color(hex: plan?.text ?? "#E0607E")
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
  /** `#RRGGBB` or `#AARRGGBB`, as Android's `parseColor` reads them. Anything else is white. */
  init(hex: String) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6 || digits.count == 8, let value = UInt64(digits, radix: 16) else {
      self = .white
      return
    }
    let channel = { (shift: UInt64) in Double((value >> shift) & 0xFF) / 255 }
    self.init(
      .sRGB,
      red: channel(16),
      green: channel(8),
      blue: channel(0),
      opacity: digits.count == 8 ? channel(24) : 1
    )
  }
}

enum Screen {
  /** A 41mm watch or smaller, where the round corners cut into a full-size set page. */
  static let compact = WKInterfaceDevice.current().screenBounds.height <= 215
}
