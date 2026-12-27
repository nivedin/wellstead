import Foundation

// The arithmetic of the screens' countdowns, apart from SwiftUI so it's tested with the store.
// `secondsLeft` is the twin of the private one in the Wear app's `Screens.kt`.

/** Whole seconds left, rounded up: a rest shows 0:00 only once it's over. */
func secondsLeft(_ endsAt: Millis, _ now: Millis) -> Int64 {
  (max(endsAt - now, 0) + 999) / 1000
}

/**
 * A moment at or before `now`, a whole number of seconds before `endsAt`, so ticks a second apart
 * from it change the count as each second goes and land on the end.
 */
func ticks(to endsAt: Millis, now: Millis = millis(Date())) -> Date {
  date(endsAt - (max(endsAt - now, 0) / 1000 + 1) * 1000)
}
