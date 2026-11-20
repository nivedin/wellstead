import Foundation
import os

private let log = Logger(subsystem: "com.nivedin.dailygoals.watch", category: "files")

/** A workout that ended here, and the bytes it was published as, which are what the phone acknowledges. */
struct EndedWorkout: Equatable {
  var workout: Workout
  var json: Data
}

/**
 * What the watch keeps in Application Support, the twin of the Wear app's files in `Store.kt`:
 * - `workout.json`, the running workout;
 * - `ended.txt`, the ids of workouts ended here, oldest first;
 * - `ended/<id>.json`, each ended workout until the phone lets it go, as the very bytes published;
 * - `plan.json`, the phone's last plan, so Home doesn't wait on a context that lacks it.
 *
 * Reads are at once. Writes are whole or not at all, one at a time in the order asked for, off the
 * main thread. A file that won't read is no use kept, and mustn't stop the app from opening: it goes.
 */
final class Files: Sendable {
  private let workoutURL: URL
  private let endedURL: URL
  private let waitingURL: URL
  private let planURL: URL
  private let queue = DispatchQueue(label: "com.nivedin.dailygoals.watch.files")

  init(folder: URL) {
    workoutURL = folder.appending(path: "workout.json")
    endedURL = folder.appending(path: "ended.txt")
    waitingURL = folder.appending(path: "ended", directoryHint: .isDirectory)
    planURL = folder.appending(path: "plan.json")
    do {
      try FileManager.default.createDirectory(at: waitingURL, withIntermediateDirectories: true)
    } catch {
      log.error("Could not make the folder: \(error, privacy: .public)")
    }
  }

  func readWorkout() -> Workout? {
    read(workoutURL) { try parseWorkout($0) }
  }

  func readPlan() -> Plan? {
    read(planURL) { try parsePlan($0) }
  }

  func readEnded() -> [String] {
    guard let text = try? String(contentsOf: endedURL, encoding: .utf8) else { return [] }
    return text.split(separator: "\n").map(String.init).filter { !$0.isEmpty }
  }

  /** The ended workouts not yet let go, each with its bytes exactly as they were written. */
  func readWaiting() -> [EndedWorkout] {
    let names = (try? FileManager.default.contentsOfDirectory(at: waitingURL, includingPropertiesForKeys: nil)) ?? []
    return names.filter { $0.pathExtension == "json" }.compactMap { url in
      guard let json = try? Data(contentsOf: url) else { return nil }
      // One at a time, so one that can't be read doesn't hide the rest.
      guard let workout = try? parseWorkout(String(decoding: json, as: UTF8.self)) else {
        log.error("Deleted \(url.lastPathComponent, privacy: .public), which won't read")
        remove(url)
        return nil
      }
      return EndedWorkout(workout: workout, json: json)
    }
  }

  func writeWorkout(_ json: Data) { write(json, to: workoutURL) }

  func deleteWorkout() { remove(workoutURL) }

  func writeEnded(_ ids: [String]) { write(Data(ids.joined(separator: "\n").utf8), to: endedURL) }

  /** Written once, and never again: these bytes are the ones the phone acknowledges by their hash. */
  func writeWaiting(_ ended: EndedWorkout) { write(ended.json, to: waitingURL.appending(path: "\(ended.workout.id).json")) }

  func deleteWaiting(_ id: String) { remove(waitingURL.appending(path: "\(id).json")) }

  func writePlan(_ json: Data) { write(json, to: planURL) }

  /** Waits until everything asked for is written. */
  func flush() { queue.sync {} }

  private func read<T>(_ url: URL, _ parse: (String) throws -> T?) -> T? {
    guard let json = try? Data(contentsOf: url) else { return nil }
    if let value = try? parse(String(decoding: json, as: UTF8.self)) { return value }
    log.error("Deleted \(url.lastPathComponent, privacy: .public), which won't read")
    remove(url)
    return nil
  }

  private func write(_ data: Data, to url: URL) {
    queue.async {
      do {
        try data.write(to: url, options: .atomic)
      } catch {
        log.error("Could not write \(url.lastPathComponent, privacy: .public): \(error, privacy: .public)")
      }
    }
  }

  private func remove(_ url: URL) {
    queue.async { try? FileManager.default.removeItem(at: url) }
  }
}
