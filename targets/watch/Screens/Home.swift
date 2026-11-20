import SwiftUI

/** What can be started: Up Next first, then the templates. A workout, once started, takes its place. */
struct Home: View {
  let store: Store
  @Environment(\.theme) private var theme

  var body: some View {
    let plan = store.plan
    let templates = plan?.templates ?? []
    let pick = plan?.upNextNow(millis(Date()), finished: store.finished)
    let upNext = pick?.planned ?? templates.first { $0.id == pick?.templateId }
    let others = templates.filter { $0 != upNext }

    NavigationStack {
      List {
        if templates.isEmpty {
          Text("Open Wellstead on your phone")
            .foregroundStyle(.secondary)
            .listRowBackground(Color.clear)
        }
        if let upNext {
          Section("Up Next") {
            Button { start(upNext) } label: {
              Row(title: upNext.name, lines: 2) { Text(pick?.reason ?? upNext.summary) }
            }
            .listItemTint(theme.fill)
          }
        }
        if !others.isEmpty {
          Section("Templates") {
            ForEach(others, id: \.id) { template in
              Button { start(template) } label: {
                Row(title: template.name) { Text(template.summary) }
              }
            }
          }
        }
      }
      .navigationTitle("Wellstead")
    }
  }

  private func start(_ template: Template) {
    Haptics.tap()
    store.start(template)
  }
}

/** A list row: a name on one line, and what's under it, quieter. */
private struct Row<Detail: View>: View {
  let title: String
  var lines = 1
  @ViewBuilder let detail: Detail

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title)
        .font(.headline)
        .lineLimit(1)
      detail
        .font(.footnote)
        .foregroundStyle(.secondary)
        .lineLimit(lines)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 4)
  }
}

extension Template {
  /** Its exercises, in order. */
  var summary: String { exercises.map(\.name).joined(separator: ", ") }
}
