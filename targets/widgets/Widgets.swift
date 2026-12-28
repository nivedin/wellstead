import SwiftUI
import WidgetKit

@main
struct WellsteadWidgets: WidgetBundle {
  var body: some Widget {
    TodayWidget()
    WeekWidget()
    StreakWidget()
    ProteinWidget()
    WaterWidget()
    WorkoutCardWidget()
  }
}
