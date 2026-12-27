import ExpoModulesCore

/**
 * Starts WatchConnectivity as the app launches, before JS: a context or a sync from the watch can be
 * what launched it, and the session has to have its delegate by the time launching ends.
 */
public class WatchLinkAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    WatchLinkSession.shared.start()
    return true
  }
}
