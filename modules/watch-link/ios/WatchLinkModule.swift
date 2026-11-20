import ExpoModulesCore

/** The iPhone's twin of the Android `WatchLinkModule`: the same calls, over WatchConnectivity. */
public class WatchLinkModule: Module {
  private var link: WatchLinkSession { .shared }

  public func definition() -> ModuleDefinition {
    Name("WatchLink")
    Events("onWatchWorkout", "onWatchSync", "onWatchState")

    OnCreate {
      WatchLinkSession.shared.attach(self)
    }

    Function("watchReady") { self.link.ready }

    Function("publishPlan") { (json: String) in
      self.link.publish(ContextKey.plan, json)
    }

    // Null when no workout is running, which tells the watch one has ended.
    Function("publishWorkout") { (json: String?) in
      self.link.publish(ContextKey.workout, json ?? "null")
    }

    AsyncFunction("pendingWorkouts") { (promise: Promise) in
      self.link.pendingWorkouts { promise.resolve($0) }
    }

    Function("forgetWorkout") { (id: String) in
      self.link.forgetWorkout(id)
    }
  }
}
