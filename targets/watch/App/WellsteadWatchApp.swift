import SwiftUI
import WatchKit

@main
struct WellsteadWatchApp: App {
  @WKApplicationDelegateAdaptor private var delegate: AppDelegate

  var body: some Scene {
    WindowGroup {
      Text("Wellstead")
        .font(.title3.weight(.semibold))
    }
  }
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    Link.shared.start()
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
