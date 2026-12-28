package expo.modules.homewidgets

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Takes what the widgets show from the app, which is the only side that can read the database. */
class HomeWidgetsModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // Whether steps are being read in the background, as far as this run of the app knows.
  private var readingSteps: Boolean? = null

  override fun definition() = ModuleDefinition {
    Name("HomeWidgets")

    // Off the JS thread: it may draw every widget there is.
    AsyncFunction("update") { data: String, written: List<String> ->
      val context = context
      if (WidgetStore.take(context, data, written)) Widgets.refresh(context)
      // A widget placed before this version never gets onEnabled, and steps can be turned off since.
      val read = WeekWidget.isPlaced(context) && WidgetStore.steps(context) != null
      if (read != readingSteps) {
        if (read) StepsWorker.schedule(context) else StepsWorker.cancel(context)
        readingSteps = read
      }
    }

    AsyncFunction("taps") { -> WidgetStore.taps(context).map { it.toJson().toString() } }

    Function("isWeekWidgetPlaced") { WeekWidget.isPlaced(context) }

    Function("startKey") { WidgetStore.startKey(context) }
  }
}
