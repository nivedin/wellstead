package expo.modules.homewidgets

import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** What the app tells the workout's card on the lock screen, and hears of what was tapped on it. */
class WorkoutCardModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("WorkoutCard")
    Events("onTap")

    OnCreate {
      CardKeeper.front = { (appContext.currentActivity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true }
    }

    OnStartObserving("onTap") { CardKeeper.heard = { sendEvent("onTap") } }

    OnStopObserving("onTap") { CardKeeper.heard = null }

    OnDestroy {
      CardKeeper.heard = null
      CardKeeper.front = { false }
    }

    // Null when no workout's under way, which takes the card away.
    AsyncFunction("show") { plan: String?, written: List<String> ->
      CardKeeper.show(context, plan?.let { CardPlan(JSONObject(it)) }, written)
    }

    AsyncFunction("taps") { -> CardKeeper.last(context)?.taps.orEmpty().map { it.toJson().toString() } }
  }
}
