import SwiftUI

/** The workout on the Lock Screen: the set to do, then its rest, then the next one. */
struct LockCard: View {
  let state: WorkoutCard.ContentState
  /** Its rest has run out, and iOS has drawn it again since. It may be a while doing so, so the set comes into view by itself. */
  let over: Bool

  static let height: CGFloat = 160

  var body: some View {
    SwiftUI.Group {
      switch state.phase {
      case .set: SetCard(state: state)
      case .held: TimeCard(state: state).overlay(alignment: .bottomTrailing) { buttons }
      case .rest where over: SetCard(state: state)
      case .rest:
        // Its buttons are over the set as well: that takes touches though it's out of sight.
        TimeCard(state: state)
          .overlay { SetCard(state: state).background(.black).accessibilityHidden(true).uncovered(at: state.to) }
          .overlay(alignment: .bottomTrailing) { buttons.covered(at: state.to) }
      }
    }
    .frame(height: Self.height)
    .foregroundStyle(.white)
    .widgetURL(URL(string: "dailygoals://workout"))
  }

  private var buttons: some View { TimeButtons(state: state).padding(13) }
}

/** A set to do: the lift and its load, the body doing it, and the one button. The bar at the foot is the whole workout. */
private struct SetCard: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    Color.clear
      .overlay(alignment: .topTrailing) {
        Pool(colour: Color(hex: state.look.pool).opacity(0.42), radius: 122).offset(x: 30, y: -52)
      }
      .overlay(alignment: .topTrailing) { Someone(picture: state.set.picture).offset(x: -4) }
      .overlay(alignment: .topLeading) {
        VStack(alignment: .leading, spacing: 0) {
          top.type(13, .semibold).monospacedDigit().line(17)
          Text(state.set.lift).type(19, .semibold, tight: 0.015).line(24, least: 0.7)
          Text(state.set.load).type(36, .bold, tight: 0.035).line(41, least: 0.6).answersTaps()
        }
        .padding(.leading, 16).padding(.top, 13).padding(.trailing, 134)
      }
      .overlay(alignment: .bottomLeading) { MainButton(set: state.set).padding(14).padding(.trailing, 70) }
      .overlay(alignment: .bottom) { Done(state: state) }
      .clipped()
  }

  private var top: Text {
    state.phase == .rest
      ? Text("Rest over").foregroundStyle(Color(hex: state.look.accent))
      : Text("\(state.name) · \(Text(timerInterval: Date(millis: state.startedAt)...Date(millis: state.startedAt + 24 * 3_600_000), countsDown: false))")
        .foregroundStyle(Color.second)
  }
}

/** The bar at the foot, hot as far as the sets are done. */
struct Done: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    GeometryReader { space in
      let hot = Color(hex: state.look.hot)
      ZStack(alignment: .leading) {
        Rectangle().fill(.white.opacity(0.24))
        UnevenRoundedRectangle(bottomTrailingRadius: 2, topTrailingRadius: 2)
          .fill(hot)
          .frame(width: space.size.width * CGFloat(state.done) / CGFloat(max(state.of, 1)))
          .shadow(color: hot, radius: 5)
      }
    }
    .frame(height: 3)
    .accessibilityElement()
    .accessibilityLabel("\(state.done) of \(state.of) sets done")
  }
}

/** A rest, or a timed set: the bar's hot, and as much of it as there's time left. */
private struct TimeCard: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    Color.clear
      .overlay(alignment: .top) { Pool(colour: Color(hex: state.look.haze).opacity(0.24), radius: 112).offset(y: -30) }
      .overlay(alignment: .top) { Clock(state: state, size: 76).offset(y: 14) }
      .overlay(alignment: .top) { HotBar(state: state).offset(y: 88 - 48) }
      .overlay(alignment: .topLeading) {
        Text(state.phase == .held ? state.set.lift : "Rest").type(13, .semibold).foregroundStyle(Color.second).line(17)
          .padding(.leading, 16).padding(.top, 13)
      }
      .overlay(alignment: .bottomLeading) { Next(state: state).padding(.leading, 16).padding(.bottom, 13).padding(.trailing, 160) }
      .clipped()
  }
}

/** The set a rest comes before, or the one being held: its lift, once that's another. */
struct Next: View {
  let state: WorkoutCard.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(state.phase == .rest && state.set.fresh ? state.set.lift : state.set.place)
        .type(13, .semibold).foregroundStyle(Color.second).line(17)
      Text(state.set.load).type(17, .bold, tight: 0.02).line(22, least: 0.7)
    }
  }
}
