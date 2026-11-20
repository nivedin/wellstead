import WatchKit

/** The phone's haptics, in what a watch has: SPEC.md, "Motion and haptics". The crown ticks by itself. */
enum Haptics {
  /** Moving between sets, unchecking, filling in a target, a step of a drag. */
  static func tap() { WKInterfaceDevice.current().play(.click) }

  /** Checking a set, finishing a workout. */
  static func success() { WKInterfaceDevice.current().play(.success) }

  /** Confirming what can't be undone. */
  static func warning() { WKInterfaceDevice.current().play(.failure) }
}
