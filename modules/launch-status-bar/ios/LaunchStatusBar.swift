import ExpoModulesCore
import UIKit

/// Gives the app its root view controller: Expo's own, but with the status bar white from its first frame, as the
/// launch screen has it (`UIStatusBarStyle` in `app.json`). Expo's is dark in light mode until JavaScript has started
/// and says how it is.
public final class LaunchStatusBar: ExpoReactDelegateHandler {
  public override func createRootViewController() -> UIViewController? {
    RootViewController()
  }
}

private final class RootViewController: ExpoRootViewController {
  override var preferredStatusBarStyle: UIStatusBarStyle {
    let said = super.preferredStatusBarStyle
    return said == .default ? .lightContent : said
  }
}
