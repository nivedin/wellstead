import Foundation

// The phone's documents, as `src/lib/watch-sync.ts` defines them, and the twin of the Wear app's
// `Model.kt`: a change to one is a change to all three. Weights are in kg.

/** The newest shape of document this app reads, which is `WATCH_VERSION` in `src/lib/watch-sync.ts`. */
let VERSION = 1

/**
 * Epoch milliseconds. Always 64 bits: `Int` is 32 on the arm64_32 watches (Series 4 to 8 and SE),
 * where a date in it overflows at run time, not at build time. `TypeTests` holds every `*_at` to it.
 */
typealias Millis = Int64

/** A document from a phone app newer than this one can read. */
struct NewerVersion: Error {}

struct Past: Equatable {
  var weightKg: Double?
  var reps: Int?
  var seconds: Int?
}

struct SetRow: Equatable {
  var id: String
  var tag: String
  var weightKg: Double?
  var reps: Int?
  var seconds: Int?
  var completedAt: Millis?
  var updatedAt: Millis
  var previous: Past? = nil

  var done: Bool { completedAt != nil }
}

struct Target: Equatable {
  var weightKg: Double?
  var reps: Int?
  var seconds: Int?
  var why: String
}

struct ExerciseRow: Equatable {
  var id: String
  var exerciseId: String
  var name: String
  var kind: String
  var supersetId: String?
  var restSeconds: Int
  var step: Double
  var target: Target?
  var sets: [SetRow]
  /** What its weights are shown and stepped in, when that isn't the workout's unit. */
  var unit: String? = nil
}

/** A stopwatch counting up on a timed set since `startedAt`. It's the watch's own: the phone never sends one. */
struct Stopwatch: Equatable {
  var setId: String
  var startedAt: Millis
}

struct Workout: Equatable {
  var id: String
  var templateId: String?
  var name: String
  var startedAt: Millis
  var endedAt: Millis?
  var discarded: Bool
  var restEndsAt: Millis?
  var restSeconds: Int?
  var updatedAt: Millis
  var exercises: [ExerciseRow]
  /** Whether the phone has shown this workout back, so its going away there means it ended. */
  var onPhone: Bool = false
  /** The unit it's shown in. An older phone app sends it with the plan only. */
  var unit: String? = nil
  var stopwatch: Stopwatch? = nil
  /**
   * Finished here and being saved to Apple Health by this watch, with its heart rate, so the phone
   * doesn't save it again (`health_saved`). Wear has no twin: its heart rate goes through the phone.
   */
  var healthSaved: Bool = false
}

/** A planned workout has no template, and is one of these with an empty id. `body` is the part of the body its picture shows. */
struct Template: Equatable {
  var id: String
  var name: String
  var exercises: [ExerciseRow]
  var body: String? = nil
}

struct HistoryEntry: Equatable {
  var id: String
  var name: String
  var startedAt: Millis
  var endedAt: Millis
  var volumeKg: Double
  var recordCount: Int
  var exercises: [ExerciseRow]
  var templateId: String? = nil
  var body: String? = nil

  var setCount: Int { exercises.reduce(0) { $0 + $1.sets.count } }

  /** The first two exercises, without their equipment. */
  var firstExercises: String {
    exercises.prefix(2).map { $0.name.substringBefore(" (") }.joined(separator: ", ")
  }
}

struct UpNext: Equatable {
  var templateId: String?
  var reason: String?
  var planned: Template? = nil
}

struct Plan: Equatable {
  var unit: String
  var fill: String
  var text: String
  var upNext: UpNext?
  var templates: [Template]
  var history: [HistoryEntry] = []
  var takenIn: Set<String> = []
  /** The start of the day Up Next was picked for. Nil from an older phone app. */
  var day: Millis? = nil
}

/** Kotlin's `copy`: the same value with some fields changed. */
protocol Copyable {}

extension Copyable {
  func with(_ change: (inout Self) -> Void) -> Self {
    var copy = self
    change(&copy)
    return copy
  }
}

extension Past: Copyable {}
extension SetRow: Copyable {}
extension Target: Copyable {}
extension ExerciseRow: Copyable {}
extension Workout: Copyable {}
extension Template: Copyable {}
extension HistoryEntry: Copyable {}
extension UpNext: Copyable {}
extension Plan: Copyable {}

extension String {
  func substringBefore(_ separator: String) -> String {
    guard let range = range(of: separator) else { return self }
    return String(self[..<range.lowerBound])
  }
}

// MARK: - Reading

func parsePlan(_ text: String) throws -> Plan {
  try JSONDecoder().decode(Plan.self, from: Data(text.utf8))
}

/** Nil when no workout is running on the phone. */
func parseWorkout(_ text: String) throws -> Workout? {
  if text.trimmingCharacters(in: .whitespacesAndNewlines) == "null" { return nil }
  return try JSONDecoder().decode(Workout.self, from: Data(text.utf8))
}

/** Any key, for reading only what's there. */
private struct Key: CodingKey {
  var stringValue: String
  var intValue: Int? { nil }
  init(_ string: String) { stringValue = string }
  init?(stringValue: String) { self.stringValue = stringValue }
  init?(intValue: Int) { nil }
}

/** Takes any value, so a row that won't read can be stepped over. */
private struct Skip: Decodable {
  init(from decoder: Decoder) throws {}
}

/** One at a time, so a row the watch can't read costs that row and not the whole list. */
private struct Readable<T: Decodable>: Decodable {
  var items: [T] = []

  init(from decoder: Decoder) throws {
    var list = try decoder.unkeyedContainer()
    while !list.isAtEnd {
      if let item = try? list.decode(T.self) {
        items.append(item)
      } else {
        _ = try list.decode(Skip.self)
      }
    }
  }
}

private typealias Object = KeyedDecodingContainer<Key>

private extension Object {
  /** Missing or null is nil; anything else must be a `T`, as with `isNull` then `get` on Wear. */
  func optional<T: Decodable>(_ key: String) throws -> T? {
    try decodeIfPresent(T.self, forKey: Key(key))
  }

  func required<T: Decodable>(_ key: String) throws -> T {
    try decode(T.self, forKey: Key(key))
  }

  /** What Wear's `optString`, `optBoolean` and `optInt` give: the fallback for anything that won't read. */
  func lenient<T: Decodable>(_ key: String, _ fallback: T) -> T {
    ((try? decodeIfPresent(T.self, forKey: Key(key))) ?? nil) ?? fallback
  }

  /** As `optJSONObject`: nil unless the key holds an object, which must then read. */
  func object<T>(_ key: String, _ read: (Object) throws -> T) throws -> T? {
    guard let inner = try? nestedContainer(keyedBy: Key.self, forKey: Key(key)) else { return nil }
    return try read(inner)
  }

  /** As `optJSONArray(…).readable`: none when it isn't a list, and each item that won't read left out. */
  func readable<T: Decodable>(_ key: String, _ type: T.Type) -> [T] {
    ((try? decodeIfPresent(Readable<T>.self, forKey: Key(key))) ?? nil)?.items ?? []
  }

  /** As `getJSONArray(…).list`: every item must read. */
  func list<T>(_ key: String, _ read: (Object) throws -> T) throws -> [T] {
    var items = try nestedUnkeyedContainer(forKey: Key(key))
    var result: [T] = []
    while !items.isAtEnd { result.append(try read(items.nestedContainer(keyedBy: Key.self))) }
    return result
  }
}

/** A document without a version is from before they were numbered. */
private func document(_ decoder: Decoder) throws -> Object {
  let json = try decoder.container(keyedBy: Key.self)
  if json.lenient("v", VERSION) > VERSION { throw NewerVersion() }
  return json
}

private func readSet(_ json: Object, fallbackId: String, now: Millis) throws -> SetRow {
  SetRow(
    id: json.lenient("id", fallbackId),
    tag: try json.required("tag"),
    weightKg: try json.optional("weight_kg"),
    reps: try json.optional("reps"),
    seconds: try json.optional("seconds"),
    completedAt: try json.optional("completed_at"),
    updatedAt: json.lenient("updated_at", now),
    previous: try json.object("previous") { past in
      Past(weightKg: try past.optional("weight_kg"), reps: try past.optional("reps"), seconds: try past.optional("seconds"))
    }
  )
}

private func readExercise(_ json: Object) throws -> ExerciseRow {
  let unit: String? = try? json.optional("unit")
  return ExerciseRow(
    id: json.lenient("id", ""),
    exerciseId: try json.required("exercise_id"),
    name: try json.required("name"),
    kind: try json.required("kind"),
    supersetId: try json.optional("superset_id"),
    restSeconds: try json.required("rest_seconds"),
    step: try json.required("step"),
    target: try json.object("target") { target in
      Target(
        weightKg: try target.optional("weight_kg"),
        reps: try target.optional("reps"),
        seconds: try target.optional("seconds"),
        why: try target.required("why")
      )
    },
    sets: try json.list("sets") { try readSet($0, fallbackId: "", now: 0) },
    // Anything else, as from a newer phone app, reads as the workout's own.
    unit: unit == "kg" || unit == "lb" ? unit : nil
  )
}

/** One that won't read costs the stopwatch, not the workout. */
private func readStopwatch(_ json: Object) -> Stopwatch? {
  guard let setId: String = try? json.required("set_id"), let startedAt: Millis = try? json.required("started_at") else {
    return nil
  }
  return Stopwatch(setId: setId, startedAt: startedAt)
}

private func readHistoryEntry(_ json: Object) throws -> HistoryEntry {
  HistoryEntry(
    id: try json.required("id"),
    name: try json.required("name"),
    startedAt: try json.required("started_at"),
    endedAt: try json.required("ended_at"),
    volumeKg: try json.required("volume_kg"),
    recordCount: try json.required("record_count"),
    exercises: try json.list("exercises", readExercise),
    templateId: try json.optional("template_id"),
    body: try json.optional("body")
  )
}

private func readTemplate(_ json: Object, id: String) throws -> Template {
  Template(id: id, name: try json.required("name"), exercises: try json.list("exercises", readExercise), body: try json.optional("body"))
}

/** A template in the plan's list, which has an id of its own. */
private struct ListedTemplate: Decodable {
  var value: Template

  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Key.self)
    value = try readTemplate(json, id: try json.required("id"))
  }
}

private struct ListedHistoryEntry: Decodable {
  var value: HistoryEntry

  init(from decoder: Decoder) throws {
    value = try readHistoryEntry(try decoder.container(keyedBy: Key.self))
  }
}

extension Plan: Decodable {
  init(from decoder: Decoder) throws {
    let json = try document(decoder)
    unit = json.lenient("unit", "kg")
    fill = json.lenient("fill", "#8C1D40")
    text = json.lenient("text", "#E0607E")
    upNext = (try? json.object("up_next") { upNext in
      UpNext(
        templateId: try upNext.optional("template_id"),
        reason: try upNext.optional("reason"),
        planned: try upNext.object("planned") { try readTemplate($0, id: "") }
      )
    }) ?? nil
    templates = json.readable("templates", ListedTemplate.self).map(\.value)
    history = json.readable("history", ListedHistoryEntry.self).map(\.value)
    takenIn = Set(json.readable("taken_in", String.self))
    day = try json.optional("day")
  }
}

extension Workout: Decodable {
  init(from decoder: Decoder) throws {
    let json = try document(decoder)
    id = try json.required("id")
    templateId = try json.optional("template_id")
    name = try json.required("name")
    startedAt = try json.required("started_at")
    endedAt = try json.optional("ended_at")
    discarded = json.lenient("discarded", false)
    restEndsAt = try json.optional("rest_ends_at")
    restSeconds = try json.optional("rest_seconds")
    updatedAt = try json.required("updated_at")
    exercises = try json.list("exercises", readExercise)
    onPhone = json.lenient("on_phone", false)
    unit = try json.optional("unit")
    stopwatch = (try? json.object("stopwatch", readStopwatch)) ?? nil
    healthSaved = json.lenient("health_saved", false)
  }
}

// MARK: - Writing

/** Sorted keys, so the same workout is always the same bytes, and its hash the same after a relaunch. */
func encodeWorkout(_ workout: Workout) throws -> Data {
  let encoder = JSONEncoder()
  encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
  return try encoder.encode(workout)
}

extension Workout: Encodable {
  // Nulls are written out, not left out: the phone tells some apart with `=== null`.
  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Key.self)
    try json.encode(VERSION, forKey: Key("v"))
    try json.encode(id, forKey: Key("id"))
    try json.encode(templateId, forKey: Key("template_id"))
    try json.encode(name, forKey: Key("name"))
    try json.encode(startedAt, forKey: Key("started_at"))
    try json.encode(endedAt, forKey: Key("ended_at"))
    try json.encode(discarded, forKey: Key("discarded"))
    try json.encode(restEndsAt, forKey: Key("rest_ends_at"))
    try json.encode(restSeconds, forKey: Key("rest_seconds"))
    try json.encode(updatedAt, forKey: Key("updated_at"))
    try json.encode(onPhone, forKey: Key("on_phone"))
    try json.encode(unit, forKey: Key("unit"))
    // Left out when there's none, as with an exercise's unit, so the document is what it was before either.
    if let stopwatch {
      var inner = json.nestedContainer(keyedBy: Key.self, forKey: Key("stopwatch"))
      try inner.encode(stopwatch.setId, forKey: Key("set_id"))
      try inner.encode(stopwatch.startedAt, forKey: Key("started_at"))
    }
    // Left out unless so, as Wear never writes it and the shared fixture has none.
    if healthSaved { try json.encode(true, forKey: Key("health_saved")) }
    var list = json.nestedUnkeyedContainer(forKey: Key("exercises"))
    for exercise in exercises { try exercise.encode(to: list.superEncoder()) }
  }
}

private extension ExerciseRow {
  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Key.self)
    try json.encode(id, forKey: Key("id"))
    try json.encode(exerciseId, forKey: Key("exercise_id"))
    try json.encode(name, forKey: Key("name"))
    try json.encode(kind, forKey: Key("kind"))
    try json.encode(supersetId, forKey: Key("superset_id"))
    try json.encode(restSeconds, forKey: Key("rest_seconds"))
    try json.encode(step, forKey: Key("step"))
    try json.encodeIfPresent(unit, forKey: Key("unit"))
    if let target {
      var inner = json.nestedContainer(keyedBy: Key.self, forKey: Key("target"))
      try inner.encode(target.weightKg, forKey: Key("weight_kg"))
      try inner.encode(target.reps, forKey: Key("reps"))
      try inner.encode(target.seconds, forKey: Key("seconds"))
      try inner.encode(target.why, forKey: Key("why"))
    } else {
      try json.encodeNil(forKey: Key("target"))
    }
    var list = json.nestedUnkeyedContainer(forKey: Key("sets"))
    for set in sets {
      var row = list.nestedContainer(keyedBy: Key.self)
      try row.encode(set.id, forKey: Key("id"))
      try row.encode(set.tag, forKey: Key("tag"))
      try row.encode(set.weightKg, forKey: Key("weight_kg"))
      try row.encode(set.reps, forKey: Key("reps"))
      try row.encode(set.seconds, forKey: Key("seconds"))
      try row.encode(set.completedAt, forKey: Key("completed_at"))
      try row.encode(set.updatedAt, forKey: Key("updated_at"))
      if let past = set.previous {
        var inner = row.nestedContainer(keyedBy: Key.self, forKey: Key("previous"))
        try inner.encode(past.weightKg, forKey: Key("weight_kg"))
        try inner.encode(past.reps, forKey: Key("reps"))
        try inner.encode(past.seconds, forKey: Key("seconds"))
      } else {
        try row.encodeNil(forKey: Key("previous"))
      }
    }
  }
}

// MARK: - Heart rate

/** One heart-rate reading: when, in ms since the epoch on the watch's clock, and beats per minute. */
struct Beat: Equatable {
  var at: Millis
  var bpm: Int
}

/** A `WatchHeart` as written: read with `document`, so one from a newer phone app throws `NewerVersion`. */
private struct HeartDocument: Decodable {
  var workoutId: String
  var beats: [Beat]

  init(from decoder: Decoder) throws {
    let json = try document(decoder)
    workoutId = try json.required("workout_id")
    var samples = try json.nestedUnkeyedContainer(forKey: Key("samples"))
    var beats: [Beat] = []
    while !samples.isAtEnd {
      var pair = try samples.nestedUnkeyedContainer()
      beats.append(Beat(at: try pair.decode(Millis.self), bpm: try pair.decode(Int.self)))
    }
    self.beats = beats
  }
}

/**
 * A `WatchHeart`: the workout's id and its readings, as written. It only reads, and never cleans:
 * the phone decides what to keep.
 */
func parseHeart(_ text: String) throws -> (String, [Beat]) {
  let doc = try JSONDecoder().decode(HeartDocument.self, from: Data(text.utf8))
  return (doc.workoutId, doc.beats)
}

/** Writing it, as Wear's `heartJson`: the version, the workout's id and `[at, bpm]` pairs, oldest first. */
private struct HeartWriting: Encodable {
  var workoutId: String
  var beats: [Beat]

  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Key.self)
    try json.encode(VERSION, forKey: Key("v"))
    try json.encode(workoutId, forKey: Key("workout_id"))
    var samples = json.nestedUnkeyedContainer(forKey: Key("samples"))
    for beat in beats {
      var pair = samples.nestedUnkeyedContainer()
      try pair.encode(beat.at)
      try pair.encode(beat.bpm)
    }
  }
}

func heartJson(workoutId: String, beats: [Beat]) -> String {
  let encoder = JSONEncoder()
  encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
  // Strings and integers only, which always encode.
  let data = (try? encoder.encode(HeartWriting(workoutId: workoutId, beats: beats))) ?? Data()
  return String(decoding: data, as: UTF8.self)
}
