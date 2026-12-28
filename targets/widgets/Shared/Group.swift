import Foundation

/** What the app and its widgets share: a folder both can read, which nothing else on the phone can. */
enum Group {
  static let id = "group.com.nivedin.dailygoals"

  static var folder: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id) }

  static func file(_ name: String) -> URL? { folder?.appendingPathComponent(name) }

  static func read<T: Decodable>(_ type: T.Type, from name: String) -> T? {
    guard let url = file(name), let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(type, from: data)
  }

  /** Whole or not at all, and readable with the phone locked, once it's been unlocked since it was turned on. */
  static func write<T: Encodable>(_ value: T?, to name: String) {
    guard let url = file(name) else { return }
    guard let value, let data = try? JSONEncoder().encode(value) else {
      try? FileManager.default.removeItem(at: url)
      return
    }
    try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
}
