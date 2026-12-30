import SwiftUI

/**
 * With no workout running: what's next to start, a page of its own, then the templates, Sync, and
 * what's been done, newest first, each opening on its sets. A workout, once started, takes its place.
 */
struct Home: View {
  let store: Store
  /** The History entry open, by id. */
  @State private var path: [String] = []

  var body: some View {
    let plan = store.plan
    let now = millis(Date())
    let templates = plan?.templates ?? []
    let pick = plan?.upNextNow(now, finished: store.finished)
    let upNext = pick?.planned ?? templates.first { $0.id == pick?.templateId }
    let others = templates.filter { $0 != upNext }
    let history = fullHistory(plan?.history ?? [], takenIn: plan?.takenIn ?? [], finished: store.finished)

    NavigationStack(path: $path) {
      Rows {
        if let upNext {
          UpNextPage(template: upNext, why: pick?.reason ?? contents(upNext.exercises)) { start(upNext) }
        } else if templates.isEmpty {
          Nothing(say: plan == nil ? "Open Wellstead\non your phone" : "Make a template\non your phone", state: store.sync, onSync: store.requestSync)
        } else {
          Color.clear.frame(height: screen.name)
        }
        if !others.isEmpty {
          Head("Templates")
          ForEach(others, id: \.id) { template in
            Row(template.name, contents(template.exercises)) { start(template) }
          }
        }
        if !templates.isEmpty || upNext != nil { Sync(state: store.sync, action: store.requestSync) }
        if !history.isEmpty {
          Head("History")
          ForEach(history, id: \.id) { entry in
            Row(entry.name, "\(dayLabel(entry.startedAt, now: now)) · \(setsLabel(entry.setCount))", entry.firstExercises) { path = [entry.id] }
          }
          Color.clear.frame(height: 20)
        }
      }
      .navigationDestination(for: String.self) { id in
        // Kept open while the phone takes it in and its entry changes hands.
        if let entry = history.first(where: { $0.id == id }) {
          // One finished here has no picture of its own yet, but its template's does.
          HistoryDetail(store: store, entry: entry, part: entry.body ?? templates.first { $0.id == entry.templateId }?.body, unit: plan?.unit ?? "kg")
        }
      }
    }
    .onAppear {
      if let index = FakeScreen.history, history.indices.contains(index), path.isEmpty { path = [history[index].id] }
    }
  }

  private func start(_ template: Template) {
    Haptics.tap()
    store.start(template)
  }
}

/** What a workout's made of, in a line: `Deadlift, Row +3`. */
private func contents(_ exercises: [ExerciseRow]) -> String {
  let first = exercises.prefix(2).map { splitName($0.name).name }.joined(separator: ", ")
  return exercises.count > 2 ? "\(first)\u{A0}+\(exercises.count - 2)" : first
}

/** The next workout, over the part of the body it's for. */
private struct UpNextPage: View {
  let template: Template
  let why: String
  let onStart: () -> Void

  var body: some View {
    let small = screen.page.small
    let room = screen.page.wide - 2 * screen.page.pad - 4
    Page {
      BodyPicture(part: template.body)
      VStack(alignment: .leading, spacing: 0) {
        Text("Up Next").type(small).foregroundStyle(Color.dim).line(17)
        Line(screen.page.titleSize, room: room, least: 0.69, .leading) { Text(template.name).type($0, .semibold, spacing: -0.035) }
          .line(screen.page.titleSize + 4)
        Line(small, room: room, .leading) { Text(why).type($0).foregroundStyle(Color.dim) }
          .line(18)
      }
      .padding(.top, screen.title)
      Main("Start", action: onStart)
    }
  }
}

/** The one main button at the foot of a page. */
struct Main: View {
  let words: String
  let action: () -> Void

  init(_ words: String, action: @escaping () -> Void) {
    self.words = words
    self.action = action
  }

  var body: some View {
    Button(action: action) {
      Pill(width: screen.page.wide - 2 * screen.page.pad, height: screen.page.button + 2, color: .main) { Text(words).type(15.5, .semibold) }
        .reaching(top: 5, bottom: 8)
    }
    .buttonStyle(Pressable())
    .padding(.top, screen.main)
  }
}

/** Nothing to start yet, and where to go for it. */
private struct Nothing: View {
  let say: String
  let state: SyncState
  let onSync: () -> Void

  var body: some View {
    let down = screen.page.high - screen.page.buttons - screen.page.button
    Page {
      Say(words: state == .noPhone ? "Phone\nnot connected" : say)
      Button(action: onSync) {
        Pill(width: state == .idle ? 84 : 100, height: screen.page.button) {
          HStack(spacing: pt(5)) {
            Sign(state == .synced ? "checkmark" : SYNC, 12, .semibold)
            Text(state == .syncing ? "Syncing" : state == .synced ? "Synced" : "Sync").type(screen.page.small + 0.5, .semibold)
          }
        }
        .reaching(leading: 20, top: 8, trailing: 20, bottom: down)
      }
      .buttonStyle(Pressable())
      .padding(.top, screen.buttons)
    }
  }
}

private let SYNC = "arrow.triangle.2.circlepath"

/** The app's mark, and what to do about there being nothing else. */
struct Say: View {
  let words: String
  /** How much lower it stands with nothing under it. */
  var lower = 0.0

  var body: some View {
    VStack(spacing: pt(16)) {
      Image("mark").resizable().scaledToFit().frame(width: pt(40))
      Text(words).type(16, .semibold, spacing: -0.015).multilineTextAlignment(.center)
    }
    .padding(.top, pt(screen.page.mark + lower))
  }
}

/**
 * Asks the phone to send everything again, and says how that went for a few seconds: synced, no
 * phone in reach, or a phone whose app isn't running to send.
 */
private struct Sync: View {
  let state: SyncState
  let action: () -> Void
  @Environment(\.theme) private var theme

  var body: some View {
    Button(action: action) {
      HStack(spacing: 6) {
        Sign(state == .synced ? "checkmark" : SYNC, 13, .semibold)
        Text(title).font(.caption2.weight(.semibold)).contentTransition(.opacity)
      }
      // In the accent while it works, quieter once it says how that went. A tap then does nothing until it's Sync again.
      .foregroundStyle(state == .idle || state == .syncing ? theme.text : .dim)
      .row()
      .animation(.easeOut(duration: 0.15), value: state)
    }
    .buttonStyle(Pressable())
    .padding(.top, 4)
  }

  private var title: String {
    switch state {
    case .idle: "Sync"
    case .syncing: "Syncing"
    case .synced: "Synced"
    case .noPhone: "Phone not connected"
    case .appClosed: "Open on iPhone"
    }
  }
}

/** The part of the body a workout's for, lit in the accent and fading into the page. One the phone doesn't say has no picture. */
struct BodyPicture: View {
  let part: String?
  var light = 1.0
  @Environment(\.theme) private var theme

  var body: some View {
    // The parts are `Near` in `src/lib/tabs/near.ts`, drawn by `scripts/one/watch-bodies.py`.
    if let part, UIImage(named: "body-\(part)") != nil {
      Image("body-\(part)")
        .resizable()
        .overlay {
          // The lit muscles' lines are light of their own, on top of the body's.
          Image("lines-\(part)").resizable().colorMultiply(theme.lines).blendMode(.plusLighter)
        }
        .scaledToFit()
        .frame(width: screen.size.width)
        .opacity(light)
        .accessibilityHidden(true)
    }
  }
}
