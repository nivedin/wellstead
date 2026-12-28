import ActivityKit
import SwiftUI
import WidgetKit

/** The workout under way: on the Lock Screen, and in the Dynamic Island while another app is open. */
struct WorkoutCardWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutCard.self) { context in
      LockCard(state: context.state, over: context.isStale)
        .activityBackgroundTint(.black)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      island(context.state, over: context.isStale)
    }
  }

  private func island(_ state: WorkoutCard.ContentState, over: Bool) -> DynamicIsland {
    let timed = state.phase == .held || (state.phase == .rest && !over)
    return DynamicIsland {
      DynamicIslandExpandedRegion(.leading) {
        Text(state.phase == .rest && !over ? "Rest" : state.set.lift)
          .type(15, .semibold).foregroundStyle(Color.second).lineLimit(1).padding(.leading, clear)
      }
      DynamicIslandExpandedRegion(.trailing) {
        Text(state.set.place).type(15, .semibold).foregroundStyle(Color.second).lineLimit(1).padding(.trailing, clear)
      }
      DynamicIslandExpandedRegion(.bottom) {
        if timed { OpenTime(state: state) } else { OpenSet(state: state) }
      }
    } compactLeading: {
      if timed { Ring(state: state) } else { Mark() }
    } compactTrailing: {
      if timed {
        Short(state: state).frame(maxWidth: 44)
      } else {
        Text(state.set.brief).type(15, .semibold).lineLimit(1)
      }
    } minimal: {
      if timed { Ring(state: state) } else { Mark() }
    }
    .keylineTint(Color(hex: state.look.rim))
    .widgetURL(URL(string: "dailygoals://workout"))
  }
}

/** As high as the island opens under the camera. iOS cuts what's in it to its own corners, so everything keeps clear of them. */
private let open: CGFloat = 104
private let clear: CGFloat = 8

/** Held open during a rest or a timed set. */
private struct OpenTime: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    Color.clear
      .frame(height: open)
      .overlay(alignment: .top) { Pool(colour: Color(hex: state.look.haze).opacity(0.28), radius: 60).offset(y: -12) }
      .overlay(alignment: .top) { Clock(state: state, size: 58).offset(y: -9) }
      .overlay(alignment: .top) {
        HotBar(state: state).offset(y: 47 - 48).mask {
          LinearGradient(
            stops: [.init(color: .clear, location: 0.03), .init(color: .white, location: 0.16), .init(color: .white, location: 0.84), .init(color: .clear, location: 0.97)],
            startPoint: .leading, endPoint: .trailing)
        }
      }
      .overlay(alignment: .bottomLeading) {
        Text(state.set.load).type(17, .bold, tight: 0.02).line(22, least: 0.7).padding(.leading, clear).padding(.bottom, 13).padding(.trailing, 150)
      }
      .overlay(alignment: .bottomTrailing) { TimeButtons(state: state, height: 36).padding(.trailing, clear).padding(.bottom, 6) }
  }
}

/** Held open with a set to do. */
private struct OpenSet: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    Color.clear
      .frame(height: open)
      .overlay(alignment: .topTrailing) { Someone(picture: state.set.picture, width: 0.95 * open).offset(x: -clear, y: -2) }
      .overlay(alignment: .topLeading) {
        Text(state.set.load).type(36, .bold, tight: 0.035).line(41, least: 0.6).answersTaps().padding(.leading, clear).padding(.trailing, clear + 96)
      }
      .overlay(alignment: .bottomLeading) { MainButton(set: state.set, height: 36).padding(.leading, clear).padding(.bottom, 6).padding(.trailing, clear + 60) }
  }
}

/** What's left of the time, round the camera. */
private struct Ring: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    ProgressView(timerInterval: Date(millis: state.from)...Date(millis: max(state.to, state.from + 1)), countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() })
      .progressViewStyle(.circular)
      .tint(Color(hex: state.look.rim))
      .frame(width: 20, height: 20)
  }
}

private struct Short: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    SwiftUI.Group {
      if state.phase == .held {
        Text(Date(millis: state.from), style: .timer)
      } else {
        Text(timerInterval: Date(millis: state.from)...Date(millis: state.to), countsDown: true)
      }
    }
    .font(.system(size: 15, weight: .semibold)).monospacedDigit().multilineTextAlignment(.trailing)
    .foregroundStyle(Color(hex: state.look.foot))
  }
}

private struct Mark: View {
  var body: some View { Image("mark").resizable().scaledToFit().frame(width: 21).accessibilityLabel("Wellstead") }
}
