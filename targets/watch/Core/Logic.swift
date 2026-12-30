import Foundation

// What the watch does with a workout, one for one with the Wear app's `Logic.kt`. Pure: the clock,
// the calendar and new ids come in as arguments.

// Far more than can be waiting on the phone at once.
private let ENDED_KEPT = 50

/** A set's place in the workout. */
struct SetAt: Equatable, Hashable {
  var exercise: Int
  var set: Int
}

extension Workout {
  func setAt(_ at: SetAt) -> SetRow { exercises[at.exercise].sets[at.set] }

  /** Whether there's still a set there: the phone's copy may have dropped it since the page was drawn. */
  func has(_ at: SetAt) -> Bool { exercises.indices.contains(at.exercise) && exercises[at.exercise].sets.indices.contains(at.set) }
}

extension ExerciseRow {
  /** The unit one exercise's weights are shown, typed and stepped in: its own, else the workout's. */
  func unitIn(_ workout: String) -> String { unit ?? workout }

  /** Whether a set has what it counts: a time for a timed one, else reps. Without it there's nothing to check. */
  func canCheck(_ set: SetRow) -> Bool {
    (kind == "duration" ? set.seconds : set.reps) != nil
  }
}

extension Template {
  /**
   * Starts a workout from a template, giving every row an id the phone will keep. Supersets get
   * fresh ids too, as on the phone, so the new workout's groups are its own.
   */
  func start(now: Millis, unit: String? = nil, newId: () -> String) -> Workout {
    let workoutId = newId()
    var supersets: [String: String] = [:]
    return Workout(
      id: workoutId,
      templateId: id.isEmpty ? nil : id,
      name: name,
      startedAt: now,
      endedAt: nil,
      discarded: false,
      restEndsAt: nil,
      restSeconds: nil,
      updatedAt: now,
      exercises: exercises.map { exercise in
        var started = exercise
        started.id = newId()
        started.supersetId = exercise.supersetId.map { group in
          if let fresh = supersets[group] { return fresh }
          let fresh = newId()
          supersets[group] = fresh
          return fresh
        }
        started.sets = exercise.sets.map { set in
          var fresh = set
          fresh.id = newId()
          fresh.completedAt = nil
          fresh.updatedAt = now
          return fresh
        }
        return started
      },
      unit: unit
    )
  }
}

extension Workout {
  /** The order sets are done in: straight through, except that a superset takes turns, with others between its exercises too. */
  func order() -> [SetAt] {
    var result: [SetAt] = []
    for index in exercises.indices {
      let superset = exercises[index].supersetId
      // The rest of a superset is done with its first exercise.
      if let superset, exercises[..<index].contains(where: { $0.supersetId == superset }) { continue }
      let group = superset == nil ? [index] : exercises.indices.filter { exercises[$0].supersetId == superset }
      let rounds = group.map { exercises[$0].sets.count }.max() ?? 0
      for round in 0..<rounds {
        for exercise in group where round < exercises[exercise].sets.count {
          result.append(SetAt(exercise: exercise, set: round))
        }
      }
    }
    return result
  }

  /**
   * Where to go next: the first set left to do after `page`, then any skipped before it, or past
   * the end when they're all done.
   */
  func nextPage(_ page: Int = -1) -> Int {
    let order = self.order()
    let later = order.indices.first { $0 > page && !setAt(order[$0]).done }
    return later ?? order.indices.first { !setAt(order[$0]).done } ?? order.count
  }

  /** The first set left to do in this exercise, or its first set. Nil when the phone left it no sets. */
  func pageOf(_ exercise: Int) -> Int? {
    let order = self.order()
    return order.firstIndex { $0.exercise == exercise && !setAt($0).done } ?? order.firstIndex { $0.exercise == exercise }
  }

  var doneCount: Int { exercises.reduce(0) { $0 + $1.sets.filter(\.done).count } }
  var setCount: Int { exercises.reduce(0) { $0 + $1.sets.count } }

  /** A set that's gone, as when the phone's copy dropped it, changes nothing. */
  func withSet(_ at: SetAt, now: Millis, _ change: (SetRow) -> SetRow) -> Workout {
    guard has(at) else { return self }
    var copy = self
    var set = change(copy.exercises[at.exercise].sets[at.set])
    set.updatedAt = now
    copy.exercises[at.exercise].sets[at.set] = set
    return copy
  }

  /** Rest follows a set, or in a superset only the turn of its last exercise. After the last set there's nothing to rest for. */
  private func restAfter(_ at: SetAt) -> Int {
    guard doneCount < setCount else { return 0 }
    let exercise = exercises[at.exercise]
    guard let superset = exercise.supersetId else { return exercise.restSeconds }
    let last = exercises.lastIndex { $0.supersetId == superset }
    return at.exercise == last ? exercise.restSeconds : 0
  }

  /** Checks a set. One with nothing to log stays as it is. */
  func complete(_ at: SetAt, now: Millis) -> Workout {
    guard has(at), exercises[at.exercise].canCheck(setAt(at)) else { return self }
    let done = withSet(at, now: now) { set in set.with { $0.completedAt = now } }
    let rest = done.restAfter(at)
    if rest > 0 { return done.withRest(now + Millis(rest) * 1000, seconds: rest, now: now).timingWhatsLeft() }
    // Lifting again, the rest before it is over.
    return (restEndsAt == nil ? done : done.withRest(nil, seconds: nil, now: now)).timingWhatsLeft()
  }

  /** The set the stopwatch is timing, while it's still there and not done. */
  func stopwatchAt() -> SetAt? {
    guard let id = stopwatch?.setId else { return nil }
    return order().first { setAt($0).id == id && !setAt($0).done }
  }

  /** The time the running stopwatch is counting towards, if its set has one. */
  func stopwatchTarget() -> Int? { stopwatchAt().flatMap { setAt($0).timeToReach() } }

  /** When it gets there. */
  func stopwatchReachesAt() -> Millis? {
    guard let target = stopwatchTarget(), let stopwatch else { return nil }
    return stopwatch.startedAt + Millis(target) * 1000
  }

  /** A stopwatch goes with its set: once that's checked or deleted there's nothing for it to time. */
  fileprivate func timingWhatsLeft() -> Workout {
    guard stopwatch != nil && stopwatchAt() == nil else { return self }
    var copy = self
    copy.stopwatch = nil
    return copy
  }

  /** Starts counting on a timed set that isn't done, in place of any stopwatch already running. */
  func startStopwatch(_ at: SetAt, now: Millis) -> Workout {
    if !has(at) || exercises[at.exercise].kind != "duration" || setAt(at).done { return self }
    var copy = self
    copy.stopwatch = Stopwatch(setId: setAt(at).id, startedAt: now)
    return copy
  }

  /**
   * Stops the stopwatch: its whole seconds go into the set, which is then checked as by hand. One
   * stopped before its first second was started by mistake, and leaves the set as it was.
   */
  func stopStopwatch(now: Millis) -> Workout {
    guard let seconds = stopwatch?.elapsed(now) else { return self }
    guard let at = stopwatchAt(), seconds != 0 else {
      var copy = self
      copy.stopwatch = nil
      return copy
    }
    return withSet(at, now: now) { set in
      var set = set
      set.seconds = seconds
      return set
    }.complete(at, now: now)
  }

  /**
   * Where a set stands, for the always-on display: its place among the sets, then what's going on
   * with it. `2/4 · Rest` while a rest runs, `1/3 · Timing` under the stopwatch, `3/3 · Done`.
   */
  func glance(_ at: SetAt, now: Millis) -> String {
    let set = setAt(at)
    let state: String? =
      if set.done { "Done" }
      else if stopwatch?.setId == set.id { "Timing" }
      else if (restEndsAt ?? 0) > now { "Rest" }
      else { nil }
    return [exercises[at.exercise].setLabel(at.set), state].compactMap { $0 }.joined(separator: " · ")
  }

  /** Unchecks a set. A rest still running goes with it if it was the last one checked, which is what started it. */
  func uncomplete(_ at: SetAt, now: Millis) -> Workout {
    guard has(at) else { return self }
    let latest = exercises.flatMap(\.sets).compactMap(\.completedAt).max()
    let startedRest = (restEndsAt ?? 0) > now && setAt(at).completedAt == latest
    let undone = withSet(at, now: now) { set in
      var set = set
      set.completedAt = nil
      return set
    }
    return startedRest ? undone.withRest(nil, seconds: nil, now: now) : undone
  }

  func withRest(_ endsAt: Millis?, seconds: Int?, now: Millis) -> Workout {
    var copy = self
    copy.restEndsAt = endsAt
    copy.restSeconds = seconds
    copy.updatedAt = now
    return copy
  }

  func adjustRest(_ deltaSeconds: Int, now: Millis) -> Workout {
    guard let restEndsAt else { return self }
    let ends = restEndsAt + Millis(deltaSeconds) * 1000
    return ends > now
      ? withRest(ends, seconds: max((restSeconds ?? 0) + deltaSeconds, 1), now: now)
      : withRest(nil, seconds: nil, now: now)
  }

  /** Takes the phone's structure, keeping whichever side edited each set and the rest last. */
  func merge(_ phone: Workout) -> Workout {
    var mine: [String: SetRow] = [:]
    // As Kotlin's `associateBy`, the last of a repeated id wins.
    for set in exercises.flatMap(\.sets) { mine[set.id] = set }
    let restIsMine = updatedAt > phone.updatedAt
    var merged = phone
    merged.onPhone = true
    merged.unit = phone.unit ?? unit
    merged.stopwatch = stopwatch
    merged.restEndsAt = restIsMine ? restEndsAt : phone.restEndsAt
    merged.restSeconds = restIsMine ? restSeconds : phone.restSeconds
    merged.updatedAt = max(updatedAt, phone.updatedAt)
    merged.exercises = phone.exercises.map { exercise in
      var kept = exercise
      kept.sets = exercise.sets.map { set in
        if let local = mine[set.id], local.updatedAt > set.updatedAt { return local }
        return set
      }
      return kept
    }
    return merged.timingWhatsLeft()
  }

  /** A workout finished here, for History until the phone has it. */
  func toHistory() -> HistoryEntry {
    HistoryEntry(
      id: id,
      name: name,
      startedAt: startedAt,
      endedAt: endedAt ?? updatedAt,
      volumeKg: exercises.flatMap(\.sets)
        .filter { $0.done && $0.tag != "warmup" }
        .reduce(0) { $0 + max($1.weightKg ?? 0, 0) * Double($1.reps ?? 0) },
      recordCount: 0,
      exercises: exercises.map { exercise in
        var kept = exercise
        kept.sets = exercise.sets.filter(\.done)
        return kept
      }.filter { !$0.sets.isEmpty },
      templateId: templateId
    )
  }
}

extension Stopwatch {
  /** Whole seconds counted so far. Never below zero, as when the clock is set back. */
  func elapsed(_ now: Millis) -> Int { Int(clamping: max(now - startedAt, 0) / 1000) }
}

extension SetRow {
  /** The time a stopwatch on this set is counting towards: the set's own, else last time's. Zero is none, as on the phone. */
  func timeToReach() -> Int? {
    guard let time = seconds ?? previous?.seconds, time > 0 else { return nil }
    return time
  }
}

/** Whether a stopwatch got to its time between two readings, which is when to say so, once. */
func justReached(_ target: Int?, before: Int, now: Int) -> Bool {
  guard let target else { return false }
  return before < target && now >= target
}

extension ExerciseRow {
  /**
   * A set's place among the working sets, as the phone counts them: a warm-up has none, and a drop
   * or failure set takes a number without showing it.
   */
  func setLabel(_ index: Int) -> String {
    switch sets[index].tag {
    case "warmup": return "Warm-up"
    case "drop": return "Drop Set"
    case "failure": return "To Failure"
    default:
      let working = sets.filter { $0.tag != "warmup" }
      // As Kotlin's `indexOf`, the first equal set.
      return "\((working.firstIndex(of: sets[index]) ?? -1) + 1)/\(working.count)"
    }
  }

  /** The same for a list of sets, in a letter or a number: `W`, `1`, `2`, `D`, `F`. */
  func setMark(_ index: Int) -> String {
    switch sets[index].tag {
    case "warmup": "W"
    case "drop": "D"
    case "failure": "F"
    default: "\(sets[...index].filter { $0.tag != "warmup" }.count)"
    }
  }
}

/** What to do about the workout the phone says is running. */
enum FromPhone: Equatable {
  case keep
  case clear
  case take(Workout)
}

/**
 * Settles the workout here with the one running on the phone, or none. The same workout merges.
 * With none here the phone's is taken up, unless it's in `ended`: finished or discarded here
 * before the phone heard, or listed by the phone as taken in. One the phone had shown back goes
 * when the phone has none, and so does one the phone lists as taken in.
 */
func settle(_ mine: Workout?, _ phone: Workout?, ended: Set<String>) -> FromPhone {
  // The phone ended it before this watch saw it shown back.
  if let mine, mine.id != phone?.id, ended.contains(mine.id) { return .clear }
  guard let phone else { return mine?.onPhone == true ? .clear : .keep }
  if let mine, mine.id == phone.id {
    let merged = mine.merge(phone)
    return merged == mine ? .keep : .take(merged)
  }
  if mine == nil && !ended.contains(phone.id) {
    var taken = phone
    taken.onPhone = true
    return .take(taken)
  }
  return .keep
}

/**
 * The workouts ended here that are still worth remembering, oldest first. One goes once the phone
 * lists it as taken in, but not while the phone still shows it as running.
 */
func stillEnded(_ ended: [String], takenIn: Set<String>, phoneId: String?) -> [String] {
  Array(ended.filter { !takenIn.contains($0) || $0 == phoneId }.suffix(ENDED_KEPT))
}

extension Plan {
  /**
   * Up Next as it holds now. Its reason was for the day the phone picked it, and a pick finished
   * here since, which the phone hasn't heard of, is no longer next.
   */
  func upNextNow(_ now: Millis, finished: [Workout], calendar: Calendar = .current) -> UpNext? {
    guard let pick = upNext else { return nil }
    let done = finished.contains { workout in
      guard !takenIn.contains(workout.id) else { return false }
      if let planned = pick.planned { return workout.templateId == nil && workout.name == planned.name }
      return workout.templateId != nil && workout.templateId == pick.templateId
    }
    if done { return nil }
    if let day, day != startOfDay(now, calendar: calendar) {
      var stale = pick
      stale.reason = nil
      return stale
    }
    return pick
  }
}

/** Local midnight on the day of `at`, as the phone works it out. */
func startOfDay(_ at: Millis, calendar: Calendar = .current) -> Millis {
  millis(calendar.startOfDay(for: date(at)))
}

extension HistoryEntry {
  /** The same workout again with its sets unchecked, as Copy Workout does on the phone. */
  func copyWorkout(now: Millis, unit: String? = nil, newId: () -> String) -> Workout {
    var copy = Template(id: id, name: name, exercises: exercises).start(now: now, unit: unit, newId: newId)
    copy.templateId = templateId
    return copy
  }
}

/** The phone's list, plus workouts finished here that it hasn't taken in yet, newest first. */
func fullHistory(_ phone: [HistoryEntry], takenIn: Set<String>, finished: [Workout]) -> [HistoryEntry] {
  let known = takenIn.union(phone.map(\.id))
  let all = phone + finished.filter { !known.contains($0.id) }.map { $0.toHistory() }
  // Stable, as Kotlin's sort is: entries that started together keep their order.
  return all.enumerated()
    .sorted { $0.element.startedAt != $1.element.startedAt ? $0.element.startedAt > $1.element.startedAt : $0.offset < $1.offset }
    .map(\.element)
}

// MARK: - Heart rate. The numbers are `src/lib/watch-sync.ts`'s, which the phone holds to.

/** A reading is kept at most this often, unless it's higher than every one kept before it. */
let HEART_EVERY: Millis = 5_000

/** The live line: the readings in the 2 minutes up to the newest. */
let HEART_WINDOW: Millis = 120_000

/** How long the watch answers one ask from the phone for live heart rate. */
let HEART_LEASE: Millis = 45_000

/** Measuring stops this long after a workout started, so a forgotten one can't run the sensor for days. */
let HEART_LONGEST: Millis = 6 * 3_600_000

/** A reading older than this isn't live: nothing shows it and nothing sends it. */
let QUIET: Millis = 10_000

/** Readings further apart than this are two stretches of the live line, never joined. */
let LIVE_GAP: Millis = 30_000

/** Heart rate the phone never took in is let go this long after its newest reading. */
let HEART_FORGOTTEN: Millis = 30 * 86_400_000

/**
 * Whether to keep `beat` after `kept`, oldest first: a real reading, later than the last kept, and
 * at least `HEART_EVERY` after it or higher than every one kept, so the highest is never lost.
 */
func keepBeat(_ kept: [Beat], _ beat: Beat) -> Bool {
  guard (1...300).contains(beat.bpm) else { return false }
  guard let last = kept.last else { return true }
  if beat.at <= last.at { return false }
  return beat.at - last.at >= HEART_EVERY || beat.bpm > kept.map(\.bpm).max()!
}

extension Array where Element == Beat {
  /** The readings in the live line's window, which ends at the newest. */
  func window() -> [Beat] {
    guard let newest = last else { return [] }
    return filter { $0.at >= newest.at - HEART_WINDOW }
  }
}

/** The newest reading, kept or not, while it's live. */
func liveHeart(_ latest: Beat?, _ now: Millis) -> Beat? {
  guard let latest, now - latest.at <= QUIET else { return nil }
  return latest
}

/** The line the watch shows: the kept readings in the two minutes up to the newest reading, and that one. */
func liveLine(_ kept: [Beat], _ latest: Beat) -> [Beat] {
  let start = kept.lastIndex { $0.at < latest.at - HEART_WINDOW }.map { $0 + 1 } ?? 0
  let window = Array(kept[start...])
  if let last = window.last, last.at >= latest.at { return window }
  return window + [latest]
}

/**
 * Whether to send the phone the kept readings' live line now: it asked within the lease, the
 * newest reading is live, and the newest kept is `HEART_EVERY` newer than the last one sent.
 */
func sendsLive(_ kept: [Beat], _ latest: Beat?, now: Millis, leaseUntil: Millis, lastSent: Millis?) -> Bool {
  if now >= leaseUntil || liveHeart(latest, now) == nil { return false }
  guard let newest = kept.last else { return false }
  guard let lastSent else { return true }
  return newest.at - lastSent >= HEART_EVERY
}

extension Workout {
  /** Whether the workout is still within the time it's measured for. */
  func measuredAt(_ now: Millis) -> Bool { now < startedAt + HEART_LONGEST }
}

/** The readings in unbroken stretches: a new one starts wherever two are more than `gap` apart. */
func heartRuns(_ beats: [Beat], gap: Millis) -> [[Beat]] {
  var runs: [[Beat]] = []
  for beat in beats {
    if let last = runs.last?.last, beat.at - last.at <= gap {
      runs[runs.count - 1].append(beat)
    } else {
      runs.append([beat])
    }
  }
  return runs
}

/** The range a line is drawn on: the readings' own, widened about its middle to at least `least` BPM. */
func heartScale(_ beats: [Beat], least: Int = 10) -> (Double, Double) {
  guard let lo = beats.map(\.bpm).min().map(Double.init), let hi = beats.map(\.bpm).max().map(Double.init) else {
    return (0, Double(least))
  }
  if hi - lo >= Double(least) { return (lo, hi) }
  let middle = (lo + hi) / 2
  return (middle - Double(least) / 2, middle + Double(least) / 2)
}

/** A point on a page: across it, and down from its top. */
struct Point: Equatable {
  var x: Double
  var y: Double
}

/** Where the heart's line runs on a page: between its `top` and its `low`, two minutes from the left edge to `right`. */
struct HeartPlace: Equatable {
  var top: Double
  var low: Double
  var right: Double

  /** The readings up to `until` as points of the line, in stretches: over a gap longer than `LIVE_GAP` nothing is drawn. */
  func lines(_ beats: [Beat], until: Millis) -> [[Point]] {
    let (lo, hi) = heartScale(beats)
    return heartRuns(beats, gap: LIVE_GAP).map { run in
      run.map {
        Point(
          x: right * (1 - Double(until - $0.at) / Double(HEART_WINDOW)),
          y: low - (low - top) * (Double($0.bpm) - lo) / (hi - lo)
        )
      }
    }
  }
}

/**
 * How steeply a smooth line leaves each of these points. It goes through every one, and between two of
 * them never higher than both or lower: it says no more than was measured.
 */
func slopes(_ points: [Point]) -> [Double] {
  if points.count < 2 { return points.map { _ in 0 } }
  let pairs = zip(points, points.dropFirst())
  let wide = pairs.map { $1.x - $0.x }
  let rise = pairs.map { ($1.y - $0.y) / ($1.x - $0.x) }
  if points.count == 2 { return [rise[0], rise[0]] }
  let inner = (0..<rise.count - 1).map { i in
    let (a, b) = (rise[i], rise[i + 1])
    let between = (a * wide[i + 1] + b * wide[i]) / (wide[i] + wide[i + 1])
    return a * b <= 0 ? 0 : (a < 0 ? -1 : 1) * min(2 * min(abs(a), abs(b)), abs(between))
  }
  return [(3 * rise.first! - inner.first!) / 2] + inner + [(3 * rise.last! - inner.last!) / 2]
}

/** How far down the smooth line through these points is at `x`, or at its nearer end when it doesn't reach. */
func heightAt(_ x: Double, _ points: [Point]) -> Double {
  guard let next = points.firstIndex(where: { $0.x >= x }) else { return points.last!.y }
  if next == 0 { return points[0].y }
  let slope = slopes(points)
  let (a, b) = (points[next - 1], points[next])
  let wide = b.x - a.x
  let t = (x - a.x) / wide
  let (from, to) = (1 - t, t)
  let ends = a.y * (1 + 2 * t) * from * from + b.y * to * to * (3 - 2 * t)
  return ends + wide * (slope[next - 1] * t * from * from - slope[next] * to * to * from)
}

/** An exercise's name and what it's done with: `Bench Press` and `Barbell`. */
func splitName(_ name: String) -> (name: String, with: String?) {
  guard let at = name.range(of: " (", options: .backwards), at.lowerBound > name.startIndex, name.hasSuffix(")") else { return (name, nil) }
  return (String(name[..<at.lowerBound]), String(name[at.upperBound...].dropLast()))
}

extension Workout {
  /** An exercise's name without its equipment, unless another here has the same: then only that tells them apart. */
  func shortName(_ exercise: ExerciseRow) -> String {
    let short = splitName(exercise.name).name
    let alike = exercises.contains { $0.name != exercise.name && splitName($0.name).name == short }
    return alike ? exercise.name : short
  }
}
