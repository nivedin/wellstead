import SwiftUI

/**
 * The running workout's two pages: the set at hand, or the rest over it, then the workout as a
 * whole. A checked set starts a rest, which covers the set's page until the set is asked for; the
 * next rest covers it again.
 */
struct WorkoutPager: View {
  let store: Store
  let workout: Workout
  /** The workout's unit, else the plan's. */
  let unit: String

  @State private var tab: Side
  /** The set on the set's page, as its place in `order()`. */
  @State private var page: Int
  /** Sets checked as last seen, to move on when one more is, here or on the phone. */
  @State private var done: Int
  /** The wheel the crown turns, and the set it was picked on. Kept here so it outlasts a trip to the other page. */
  @State private var chosen: Choice?
  /** Whether the set's page was asked for over the rest. */
  @State private var editing: Bool
  /** The time as last looked at, again when a rest ends: whether one runs is read against it. */
  @State private var clock = Date()
  /** Set when the last set is checked: the second page scrolls to Finish once it shows. */
  @State private var toEnd = false

  @State private var touch = Touch()
  @GestureState private var touching = false
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.isLuminanceReduced) private var dim

  enum Side { case set, overview }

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
    _editing = State(initialValue: FakeScreen.editing)
  }

  var body: some View {
    let order = workout.order()
    let last = max(order.count - 1, 0)
    let resting = isResting(at: clock)
    let index = min(page, last)

    TabView(selection: $tab) {
      Group {
        if order.isEmpty {
          EmptyPage(workout: workout)
        } else if resting && !editing, let endsAt = workout.restEndsAt {
          RestPage(store: store, workout: workout, page: index, endsAt: endsAt, unit: unit) {
            Haptics.tap()
            editing = true
          }
          .transition(.opacity)
        } else {
          SetPage(
            store: store,
            workout: workout,
            order: order,
            index: index,
            unit: unit,
            active: tab == .set,
            resting: resting,
            chosen: $chosen,
            onMove: { page = $0 },
            onRest: {
              Haptics.tap()
              editing = false
            }
          )
          .transition(.opacity)
        }
      }
      .animation(.easeOut(duration: 0.22), value: resting && !editing)
      .ignoresSafeArea()
      .tag(Side.set)
      Overview(store: store, workout: workout, shown: tab == .overview, toEnd: $toEnd) { exercise in
        // An exercise the phone left with no sets has no page to open.
        guard let to = workout.pageOf(exercise) else { return }
        Haptics.tap()
        page = to
        // Asked for by name, so a rest in progress doesn't cover it.
        editing = isResting(at: Date())
        withAnimation(.easeOut(duration: 0.25)) { tab = .set }
      }
      .tag(Side.overview)
    }
    // Each page has its own dots, in their place among what else is on it.
    .tabViewStyle(.page(indexDisplayMode: .never))
    .ignoresSafeArea()
    .simultaneousGesture(
      DragGesture(minimumDistance: 5, coordinateSpace: .global)
        .updating($touching) { _, on, _ in on = true }
        .onChanged { touch.drag = $0 }
    )
    // Let go, or taken over by a turn of the page.
    .onChange(of: touching) { _, on in if !on { touch.drag = nil } }
    .environment(touch)
    // Kept behind the always-on display's page, so it's where it was when the wrist comes back up.
    .opacity(dim ? 0 : 1)
    .accessibilityHidden(dim)
    .overlay {
      if dim { WristDown(workout: workout, at: order.isEmpty ? nil : order[index], unit: unit, seen: clock) }
    }
    // Moves on when a set is checked, here or on the phone, and to Finish after the last.
    .onChange(of: workout.doneCount) { _, count in
      defer { done = count }
      guard count > done else { return }
      editing = false
      let next = workout.nextPage(page)
      if next > last {
        toEnd = true
        withAnimation(.easeOut(duration: 0.25)) { tab = .overview }
      } else {
        page = next
      }
    }
    .onChange(of: resting) { _, now in if !now { editing = false } }
    // The clock may have moved while the app was away.
    .onChange(of: scenePhase) { _, phase in if phase == .active { clock = Date() } }
    .task(id: workout.restEndsAt) { await followRest() }
    .task(id: workout.stopwatch) { await followStopwatch() }
  }

  /** Whether a buzz now is felt: the app on screen, or kept running by its workout session. */
  private var awake: Bool { scenePhase == .active || Session.shared.heart.measured }

  private func isResting(at now: Date) -> Bool {
    guard let endsAt = workout.restEndsAt else { return false }
    return date(endsAt) > now
  }

  /**
   * Looks again when the rest ends, and buzzes if that's on screen. The sleep runs on its own
   * clock, so it waits again until the wall clock, which the rest is set by, agrees.
   */
  private func followRest() async {
    clock = Date()
    guard let endsAt = workout.restEndsAt, date(endsAt) > Date() else { return }
    while case let wait = date(endsAt).timeIntervalSinceNow, wait > 0 {
      try? await Task.sleep(for: .seconds(wait + 0.05))
      if Task.isCancelled { return }
    }
    clock = Date()
    // Only on time, and in sight or in a workout session, which keeps the app awake with the wrist
    // down. Otherwise a notification says it (`Alarms`).
    if awake && -date(endsAt).timeIntervalSinceNow < 2 { Haptics.restOver() }
  }

  /** Says when the stopwatch reaches its set's time, on whichever page shows, once for each run. */
  private func followStopwatch() async {
    guard let stopwatch = workout.stopwatch, let target = workout.stopwatchTarget(),
      let reaches = workout.stopwatchReachesAt()
    else { return }
    let before = stopwatch.elapsed(millis(Date()))
    let wait = Double(reaches - millis(Date())) / 1000
    guard wait > 0 else { return }
    try? await Task.sleep(for: .seconds(wait + 0.01))
    if Task.isCancelled { return }
    if awake && justReached(target, before: before, now: stopwatch.elapsed(millis(Date()))) {
      Haptics.reached()
    }
  }
}

/** Which wheel the crown turns, on which set. */
struct Choice: Equatable {
  var setId: String
  var field: Field
}

/**
 * The workout on the always-on display, in a few lit pixels. Whether it's resting, and the heart's
 * line, are looked at again when the minute turns, a rest ends or the workout changes, and not as each
 * reading comes: the screen is redrawn only then.
 */
private struct WristDown: View {
  let workout: Workout
  let at: SetAt?
  let unit: String
  /** When the pages last looked at the time, as when a rest ends. */
  let seen: Date
  @State private var beats: [Beat] = []

  private struct Moment: Equatable {
    var minute: Date
    var seen: Date
    var workout: Workout
  }

  var body: some View {
    TimelineView(.everyMinute) { minute in
      StillPage(workout: workout, at: at, unit: unit, now: millis(max(minute.date, seen)), beats: beats)
        .onChange(of: Moment(minute: minute.date, seen: seen, workout: workout), initial: true) {
          // Up to the newest reading, and not once there's been none for a while.
          let kept = Session.shared.heart.beats.window()
          beats = millis(Date()) - (kept.last?.at ?? 0) < 60_000 ? kept : []
        }
    }
    .ignoresSafeArea()
  }
}
