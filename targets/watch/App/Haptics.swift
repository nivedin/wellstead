import WatchKit

/** The phone's haptics, in what a watch has: SPEC.md, "Motion and haptics". The crown ticks by itself. */
enum Haptics {
  /** Moving between sets, unchecking, filling in a target, a step of a drag. */
  static func tap() { WKInterfaceDevice.current().play(.click) }

  /** Checking a set, finishing a workout. */
  static func success() { WKInterfaceDevice.current().play(.success) }

  /** Confirming what can't be undone, and a check with nothing to log. */
  static func warning() { WKInterfaceDevice.current().play(.failure) }

  /** A rest is over, with the app on screen or in a workout session. Otherwise a notification says so (`Alarms`). */
  static func restOver() { WKInterfaceDevice.current().play(.notification) }

  /** A stopwatch reached its set's time, with the app on screen. */
  static func reached() { WKInterfaceDevice.current().play(.directionUp) }
}
