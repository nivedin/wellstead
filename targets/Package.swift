// swift-tools-version:5.9
// The watch app's model, logic and store as a package of their own, so they're tested without the
// app: `swift test` here on the Mac, or `xcodebuild test -scheme WellsteadWatchCore-Package` on a watch
// Simulator. The sources are the app's own: all of `watch/Core`, and the files of `watch/App`
// that need no WatchKit. They sit inside the watch target's folder, so the package can't:
// everything there is built into the app.
import PackageDescription

let package = Package(
  name: "WellsteadWatchCore",
  // macOS 14 for Observation, which the store's `@Observable` needs.
  platforms: [.watchOS(.v10), .macOS(.v14)],
  products: [
    .library(name: "WellsteadWatchCore", targets: ["WellsteadWatchCore"]),
    .library(name: "WellsteadWidgetsCore", targets: ["WellsteadWidgetsCore"]),
  ],
  targets: [
    .target(
      name: "WellsteadWatchCore",
      path: "watch",
      // The rest of the app, which needs WatchKit or SwiftUI. A file added there is listed here too.
      exclude: [
        "Info.plist", "expo-target.config.js", "Assets.xcassets", "Debug", "Screens",
        "App/Link.swift", "App/WellsteadWatchApp.swift", "App/Haptics.swift", "App/Session.swift",
        "App/Alarms.swift",
      ],
      sources: ["Core", "App/Store.swift", "App/Files.swift", "App/Time.swift"]
    ),
    .testTarget(name: "WatchCoreTests", dependencies: ["WellsteadWatchCore"], path: "WatchCoreTests"),
    // The widgets' and the Lock Screen card's: what needs neither WidgetKit nor SwiftUI.
    .target(name: "WellsteadWidgetsCore", path: "widgets/Core"),
    .testTarget(name: "WidgetsCoreTests", dependencies: ["WellsteadWidgetsCore"], path: "WidgetsCoreTests"),
  ]
)
