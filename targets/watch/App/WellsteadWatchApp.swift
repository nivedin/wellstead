import SwiftUI
import WatchKit

@main
struct WellsteadWatchApp: App {
  @WKApplicationDelegateAdaptor private var delegate: AppDelegate

  var body: some Scene {
    WindowGroup {
      Root(store: .shared)
    }
  }
}

extension Store {
  static let shared = Store(files: Files(folder: .applicationSupportDirectory), phone: Link.shared)
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    let store = Store.shared
    Link.shared.start { context in
      store.receive(context)
      #if DEBUG
      FakePhone.play(store)
      #endif
    }
    #if DEBUG
    // A watch Simulator paired with no phone never activates.
    Task { @MainActor in
      try? await Task.sleep(for: .seconds(3))
      FakePhone.play(store)
    }
    #endif
  }

  func applicationWillResignActive() {
    // A crown turn still waiting on its delay is kept before the app may be suspended.
    Store.shared.flush()
  }

  func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
    for task in backgroundTasks {
      if let delivery = task as? WKWatchConnectivityRefreshBackgroundTask {
        // Kept until everything the phone sent has arrived.
        Link.shared.handle(delivery)
      } else {
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }
}
