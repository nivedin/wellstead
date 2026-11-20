// swift-tools-version:5.9
// The watch app's model and logic as a package of their own, so they're tested without the app:
// `swift test` here on the Mac, or `xcodebuild test -scheme WellsteadWatchCore` on a watch
// Simulator. The sources are the app's own, in `watch/Core`. They sit inside the watch target's
// folder, so the package can't: everything there is built into the app.
import PackageDescription

let package = Package(
  name: "WellsteadWatchCore",
  platforms: [.watchOS(.v10), .macOS(.v13)],
  products: [.library(name: "WellsteadWatchCore", targets: ["WellsteadWatchCore"])],
  targets: [
    .target(name: "WellsteadWatchCore", path: "watch/Core"),
    .testTarget(name: "WatchCoreTests", dependencies: ["WellsteadWatchCore"], path: "WatchCoreTests"),
  ]
)
