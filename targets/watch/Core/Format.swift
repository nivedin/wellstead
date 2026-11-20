import Foundation

// How the watch writes numbers, weights, times and days: the formatting half of the Wear app's
// `Logic.kt`, kept apart here. `fixtures/watch-sync/logic-cases.json` holds both to the same answers.

let KG_PER_LB = 0.45359237

/** `70 × 5`, or `60s` for a timed set. */
func formatValues(_ weightKg: Double?, _ reps: Int?, _ seconds: Int?, _ unit: String) -> String {
  if let seconds { return "\(seconds)s" }
  let weight = weightKg.map { "\(formatWeight(displayWeight($0, unit))) × " } ?? ""
  return weight + (reps.map(String.init) ?? "–")
}

/** `Today`, `Yesterday`, else `Mon 2 Nov`. */
func dayLabel(_ at: Millis, now: Millis, calendar: Calendar = .current, locale: Locale = .current) -> String {
  let yesterday = calendar.date(byAdding: .day, value: -1, to: date(now)).map(millis) ?? now
  switch dayNumber(at, calendar) {
  case dayNumber(now, calendar): return "Today"
  case dayNumber(yesterday, calendar): return "Yesterday"
  default:
    let format = DateFormatter()
    format.calendar = calendar
    format.timeZone = calendar.timeZone
    format.locale = locale
    format.dateFormat = "EEE d MMM"
    return format.string(from: date(at))
  }
}

private func dayNumber(_ at: Millis, _ calendar: Calendar) -> Int {
  let day = date(at)
  return calendar.component(.year, from: day) * 1000 + (calendar.ordinality(of: .day, in: .year, for: day) ?? 0)
}

func formatMinutes(_ ms: Millis) -> String {
  let minutes = ms / 60_000
  return minutes < 60 ? "\(minutes) min" : "\(minutes / 60) h \(minutes % 60) min"
}

func setsLabel(_ count: Int) -> String { count == 1 ? "1 set" : "\(count) sets" }

func formatVolume(_ kg: Double, _ unit: String, locale: Locale = .current) -> String {
  let format = NumberFormatter()
  format.locale = locale
  format.numberStyle = .decimal
  format.maximumFractionDigits = 0
  // As Java's integer format rounds.
  format.roundingMode = .halfEven
  let shown = displayWeight(kg, unit)
  return "\(format.string(from: NSNumber(value: shown)) ?? formatNumber(shown)) \(unit)"
}

/** Kotlin's `round`, which takes a tie to the even side. */
func displayWeight(_ kg: Double, _ unit: String) -> Double {
  unit == "lb"
    ? (kg / KG_PER_LB * 10).rounded(.toNearestOrEven) / 10
    : (kg * 100).rounded(.toNearestOrEven) / 100
}

func formatNumber(_ value: Double) -> String {
  if value.isFinite && value == value.rounded(.towardZero) && abs(value) < 9.2e18 { return String(Int64(value)) }
  return "\(value)"
}

/** `1:05`, or `1:02:05` past the hour. Never below zero, as when the phone's clock runs ahead. */
func formatClock(_ seconds: Int64) -> String {
  let s = max(seconds, 0)
  let two = { (n: Int64) in n < 10 ? "0\(n)" : "\(n)" }
  return s >= 3600 ? "\(s / 3600):\(two(s / 60 % 60)):\(two(s % 60))" : "\(s / 60):\(two(s % 60))"
}

/** A weight with a real minus when it's help from a machine, which is stored negative. */
func formatWeight(_ value: Double) -> String { value < 0 ? "−\(formatNumber(-value))" : formatNumber(value) }

/**
 * One step of the crown, in the display unit, never past zero. Help from a machine is negative and
 * stays so: up is more of it.
 */
func stepWeight(_ kg: Double?, _ step: Double, up: Bool, _ unit: String) -> Double {
  let shown = displayWeight(kg ?? 0, unit)
  let size = max(abs(shown) + (up ? step : -step), 0)
  let next = shown < 0 && size > 0 ? -size : size
  return unit == "lb" ? next * KG_PER_LB : next
}

func date(_ at: Millis) -> Date { Date(timeIntervalSince1970: Double(at) / 1000) }

func millis(_ date: Date) -> Millis { Millis((date.timeIntervalSince1970 * 1000).rounded()) }
