import Foundation
import WidgetKit

/**
 * What the app tells its widgets, and what's logged on them. A widget draws in a process of its own, so each thing in the
 * folder they share has one that writes it: what's told is the app's, and what's logged a file each.
 */
enum HomeKeeper {
  private static let file = "home.json"
  private static let key = "start-key.json"

  private static var now: Millis { Millis(Date().timeIntervalSince1970 * 1000) }

  /** Nothing until the app has run. */
  static func read() -> Home? { Group.read(HomeData.self, from: file).map { Home(data: $0, taps: taps()) } }

  static func take(_ json: String, written: [String]) throws {
    let last = Group.read(HomeData.self, from: file)
    let data = try Home.taking(Data(json.utf8), after: last)
    if data != last { Group.write(data, to: file) }
    for id in written { Group.write(HomeTap?.none, to: name(id)) }
    if data != last || !written.isEmpty { WidgetCenter.shared.reloadAllTimelines() }
  }

  static func log(_ kind: HomeTap.Kind, _ amount: Int) {
    let id = UUID().uuidString.lowercased()
    Group.write(HomeTap(id: id, kind: kind, amount: amount, at: now), to: name(id))
  }

  /** Oldest first. */
  static func taps() -> [HomeTap] {
    let files = Group.folder.flatMap { try? FileManager.default.contentsOfDirectory(atPath: $0.path) } ?? []
    return files.filter { $0.hasPrefix("tap-") }.compactMap { Group.read(HomeTap.self, from: $0) }.sorted { $0.at < $1.at }
  }

  private static func name(_ id: String) -> String { "tap-\(id).json" }

  /** What only the app and its widgets know. Start's link carries it, so a link made anywhere else can't start a workout. */
  static func startKey() -> String {
    if let known = Group.read(String.self, from: key) { return known }
    let made = UUID().uuidString
    Group.write(made, to: key)
    return made
  }
}
