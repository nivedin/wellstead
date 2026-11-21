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
  static let shared = Store(files: Files(folder: .applicationSupportDirectory), phone: Link.shared, recorder: Session.shared)
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    let session = Session.shared
    session.send = { Link.shared.sendHeart($0) }
    Link.shared.onHeartAsk = { session.asked(millis(Date())) }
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

  func applicationDidBecomeActive() {
    // The one time a workout session may start, so its permission sheet can show.
    Session.shared.frontmost = true
  }

  func applicationWillResignActive() {
    Session.shared.frontmost = false
    // A crown turn still waiting on its delay is kept before the app may be suspended.
    Store.shared.flush()
  }

  /** Relaunched for a workout session that was running when the app was closed. */
  func handleActiveWorkoutRecovery() {
    _ = Store.shared
    Session.shared.recover()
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
