import ExpoModulesCore

/** Takes what the widgets show from the app, which is the only side that can read the database. */
public class HomeWidgetsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HomeWidgets")

    AsyncFunction("update") { (data: String, written: [String]) in try HomeKeeper.take(data, written: written) }

    AsyncFunction("taps") { () -> [String] in
      let encoder = JSONEncoder()
      return try HomeKeeper.taps().map { String(decoding: try encoder.encode($0), as: UTF8.self) }
    }

    // It's asked for the sake of steps with the app shut, which only Android has a permission for.
    Function("isWeekWidgetPlaced") { false }

    Function("startKey") { HomeKeeper.startKey() }
  }
}
