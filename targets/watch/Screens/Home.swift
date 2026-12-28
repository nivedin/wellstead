import SwiftUI

/**
 * What can be started: Up Next first, then the templates; Sync; then History, newest first, each
 * opening on what was done. A workout, once started, takes its place.
 */
struct Home: View {
  let store: Store
  @Environment(\.theme) private var theme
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
      List {
        if templates.isEmpty && upNext == nil {
          // Faded while Sync says how it went, which may say the same, and kept in place so Sync doesn't move.
          Text(plan == nil ? "Open Wellstead on your phone" : "Make a template on your phone")
            .foregroundStyle(.secondary)
            .opacity(store.sync == .idle || store.sync == .syncing ? 1 : 0)
            .animation(.easeOut(duration: 0.15), value: store.sync)
            .listRowBackground(Color.clear)
        }
        if let upNext {
          Section("Up Next") {
            Button { start(upNext) } label: {
              Row(title: upNext.name) {
                // A template with nothing in it yet has no line to show.
                let detail = pick?.reason ?? upNext.summary
                if !detail.isEmpty { Text(detail).lineLimit(2) }
              }
            }
            .listItemTint(theme.fill)
          }
        }
        if !others.isEmpty {
          Section("Templates") {
            ForEach(others, id: \.id) { template in
              Button { start(template) } label: {
                Row(title: template.name) {
                  if !template.summary.isEmpty { Text(template.summary).lineLimit(1) }
                }
              }
            }
          }
        }
        SyncButton(state: store.sync, action: store.requestSync)
        if !history.isEmpty {
          Section("History") {
            ForEach(history, id: \.id) { entry in
              NavigationLink(value: entry.id) {
                Row(title: entry.name) {
                  Text("\(dayLabel(entry.startedAt, now: now)) · \(setsLabel(entry.setCount))").lineLimit(1)
                  if !entry.exercises.isEmpty { Text(entry.firstExercises).lineLimit(2) }
                }
              }
            }
          }
        }
      }
      .navigationTitle("Wellstead")
      .navigationDestination(for: String.self) { id in
        // Kept open while the phone takes it in and its entry changes hands.
        if let entry = history.first(where: { $0.id == id }) {
          HistoryDetail(store: store, entry: entry, unit: plan?.unit ?? "kg")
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

/**
 * Asks the phone to send everything again, and says how that went for a few seconds: synced, no
 * phone in reach, or a phone whose app isn't running to send.
 */
private struct SyncButton: View {
  let state: SyncState
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 6) {
        if state == .syncing { ProgressView().controlSize(.small).fixedSize() }
        Text(title)
          // Bright while it works, quieter once it says how that went. A tap then does nothing until it's Sync again.
          .foregroundStyle(state == .idle || state == .syncing ? .primary : .secondary)
          .multilineTextAlignment(.center)
          .lineLimit(2)
          .contentTransition(.opacity)
      }
      .frame(maxWidth: .infinity, minHeight: 32)
      .animation(.easeOut(duration: 0.15), value: state)
    }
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

/** A list row: a name on one line, and what's under it, quieter. */
private struct Row<Detail: View>: View {
  let title: String
  @ViewBuilder let detail: Detail

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Marquee(text: title)
        .font(.headline)
      detail
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 4)
  }
}

extension Template {
  /** Its exercises, in order. */
  var summary: String { exercises.map(\.name).joined(separator: ", ") }
}
