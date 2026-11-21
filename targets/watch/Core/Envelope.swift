import Foundation

// What the iPhone and the Apple Watch put in their application contexts, around the documents of
// `src/lib/watch-sync.ts`. Each side's context is its whole state: WatchConnectivity keeps only the
// newest one, and hands it over even when the other app isn't running. The Wear app has no twin of
// this: the Data Layer keeps an item per document, and deleting one is the acknowledgement.
//
// The iPhone's module builds this same file, through a link in `modules/watch-link/ios`.

enum ContextKey {
  /** Phone: the plan, deflated. A context without it leaves the watch's plan as it was. */
  static let plan = "plan"
  /** Phone: the running workout, deflated; the JSON `null` when there's none, which tells the watch it ended. */
  static let workout = "workout"
  /** Phone: `[id: hash]` of the watch's workouts it has taken in, each as the bytes it took in. */
  static let received = "received"
  /** Both: when it was sent, in epoch milliseconds, so sending the same again still arrives. */
  static let at = "at"
  /** Watch: `[id: deflated workout]`, its running workout and each ended one it hasn't let go. */
  static let workouts = "workouts"
  /** Watch, as a message rather than in its context: send everything again. The phone answers at once. */
  static let sync = "sync"
  /**
   * Phone, as a message: it shows the running workout, and wants its live heart rate for the next
   * `HEART_LEASE`. Sent at once and every `HEART_ASK`, the twin of Wear's `/phone/heart`.
   */
  static let heart = "heart"
  /**
   * Watch, as a message while the phone's lease lasts: a `WatchHeart` JSON string holding the
   * readings of the last two minutes, the twin of Wear's `/watch/heart/live`.
   */
  static let heartLive = "heart_live"
}

/** Raw DEFLATE, which is what Apple's `.zlib` writes and node's `deflateRawSync` makes. */
func deflate(_ data: Data) throws -> Data {
  try (data as NSData).compressed(using: .zlib) as Data
}

func inflate(_ data: Data) throws -> Data {
  try (data as NSData).decompressed(using: .zlib) as Data
}

/** The watch's workouts in a context, inflated. One that won't inflate is left out. */
func listedWorkouts(_ context: [String: Any]) -> [String: Data] {
  guard let packed = context[ContextKey.workouts] as? [String: Data] else { return [:] }
  return packed.compactMapValues { try? inflate($0) }
}

/**
 * The workouts the phone hasn't taken in as they are now. One that changed after it was taken in
 * hashes differently, so it's new again.
 */
func unreceived(_ workouts: [String: Data], received: [String: String], hash: (Data) -> String) -> [String: Data] {
  workouts.filter { id, json in received[id] != hash(json) }
}

/** The phone's acknowledgements the watch still needs: one for a workout it no longer lists, it has let go. */
func stillListed(_ received: [String: String], by workouts: [String: Data]) -> [String: String] {
  received.filter { id, _ in workouts[id] != nil }
}

/** Whether the watch can let an ended workout go: the phone took in these very bytes, or lists it as taken in. */
func isReleased(_ id: String, _ json: Data, received: [String: String], takenIn: Set<String>, hash: (Data) -> String) -> Bool {
  received[id] == hash(json) || takenIn.contains(id)
}
