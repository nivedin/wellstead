import SwiftUI

/** The running workout's two pages: the set at hand, then the workout as a whole. */
struct WorkoutPager: View {
  let store: Store
  let workout: Workout
  /** The workout's unit, else the plan's. */
  let unit: String

  @State private var tab: Page
  /** The set on the set's page, as its place in `order()`. */
  @State private var page: Int
  /** Sets checked as last seen, to move on when one more is, here or on the phone. */
  @State private var done: Int
  /** The wheel the crown turns, and the set it was picked on. Kept here so it outlasts a trip to the other page. */
  @State private var chosen: Choice?

  enum Page { case set, overview }

  init(store: Store, workout: Workout, unit: String) {
    self.store = store
    self.workout = workout
    self.unit = unit
    let order = workout.order()
    // A stopwatch left running is what to come back to, as after the app was closed.
    let start = workout.stopwatchAt().flatMap(order.firstIndex) ?? workout.nextPage()
    _page = State(initialValue: min(start, max(order.count - 1, 0)))
    _done = State(initialValue: workout.doneCount)
    _tab = State(initialValue: FakeScreen.page == 1 ? .overview : .set)
  }

  var body: some View {
    let order = workout.order()
    let last = max(order.count - 1, 0)

    TabView(selection: $tab) {
      Group {
        if order.isEmpty {
          EmptyPage(workout: workout)
        } else {
          SetPage(
            store: store,
            workout: workout,
            order: order,
            index: min(page, last),
            unit: unit,
            active: tab == .set,
            chosen: $chosen,
            onMove: { page = $0 }
          )
        }
      }
      .tag(Page.set)
      Overview(store: store, workout: workout)
        .tag(Page.overview)
    }
    .tabViewStyle(.page)
    // Moves on when a set is checked, here or on the phone, and to Finish after the last.
    .onChange(of: workout.doneCount) { _, count in
      defer { done = count }
      guard count > done else { return }
      let next = workout.nextPage(page)
      if next > last {
        withAnimation(.easeOut(duration: 0.25)) { tab = .overview }
      } else {
        page = next
      }
    }
  }
}

/** Which wheel the crown turns, on which set. */
struct Choice: Equatable {
  var setId: String
  var field: Field
}

/** A workout started on the phone with nothing in it yet. Only the phone can add to it. */
private struct EmptyPage: View {
  let workout: Workout

  var body: some View {
    VStack(spacing: 4) {
      Text(workout.name)
        .font(.headline)
        .lineLimit(1)
      Clock(startedAt: workout.startedAt)
      Text("Add exercises on your phone")
        .font(.footnote)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
        .padding(.top, 4)
    }
    .padding(.horizontal)
  }
}
