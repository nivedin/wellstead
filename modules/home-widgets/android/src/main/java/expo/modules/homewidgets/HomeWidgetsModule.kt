package expo.modules.homewidgets

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Takes what the widgets show from the app, which is the only side that can read the database. */
class HomeWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HomeWidgets")

    Function("update") { data: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      WidgetStore.save(context, data)
      UpNextWidget.refresh(context)
      WeekWidget.refresh(context)
    }
  }
}
