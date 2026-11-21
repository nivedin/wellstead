import SwiftUI

/**
 * The whole app, in the phone's accent: the running workout while there is one, as on Wear, else
 * Home. The workout has no way back to Home but Finish and Discard.
 */
struct Root: View {
  let store: Store

  var body: some View {
    let theme = Theme(store.plan)
    Group {
      if let workout = store.workout {
        WorkoutPager(store: store, workout: workout, unit: workout.unit ?? store.plan?.unit ?? "kg")
          .id(workout.id)
          .transition(.opacity)
      } else if store.outdated {
        Outdated()
          .transition(.opacity)
      } else if store.loaded {
        Home(store: store)
          .transition(.opacity)
      }
      // Otherwise nothing, until the phone's first context: there's nothing yet to show.
    }
    .animation(.easeOut(duration: 0.2), value: store.workout?.id)
    .animation(.easeOut(duration: 0.2), value: store.outdated)
    .environment(\.theme, theme)
    .tint(theme.text)
    #if DEBUG
    .modifier(FakeDim())
    #endif
  }
}

/** The phone's app sends a newer plan than this app reads, so there's nothing here it can show. */
private struct Outdated: View {
  var body: some View {
    Text("Update the watch app")
      .foregroundStyle(.secondary)
      .multilineTextAlignment(.center)
      .padding(.horizontal)
  }
}

#if DEBUG
/** The always-on display's look, for screenshots (`-FakeDim`). */
private struct FakeDim: ViewModifier {
  func body(content: Content) -> some View {
    if FakeScreen.dim {
      content.environment(\.isLuminanceReduced, true)
    } else {
      content
    }
  }
}
#endif
