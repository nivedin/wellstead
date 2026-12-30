package com.nivedin.dailygoals

import android.view.View
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Text

/** Turning the bezel by a notch sends about this many pixels. */
private const val PIXELS_PER_STEP = 30f

/** The most a line across the top of the page has room for. */
private val ACROSS = 162.dp

/** One set: its numbers on dials, what was done last time, and ✓ to log it. */
@Composable
fun SetPage(
  workout: Workout,
  order: List<SetAt>,
  index: Int,
  onMove: (Int) -> Unit,
  unit: String,
  measured: Boolean,
  /** What's left of the rest this set was opened over. */
  rest: (() -> Long)?,
  onRest: () -> Unit,
  active: Boolean,
  chosen: Pair<String, Field>?,
  onChoose: (Pair<String, Field>) -> Unit,
) {
  val view = LocalView.current
  val at = order[index]
  val exercise = workout.exercises[at.exercise]
  val set = workout.setAt(at)
  val shownIn = exercise.unitIn(unit)
  val fields = exercise.fields()
  val timed = exercise.kind == "duration" && !set.done
  val stopwatch = workout.stopwatch?.takeIf { timed && it.setId == set.id }
  val field = chosen?.takeIf { it.first == set.id }?.second?.takeIf { it in fields } ?: fields.first()
  val reels = fields.associateWith { key(it) { rememberReel(at, set.id, it, shownIn, view) } }
  val focus = remember { FocusRequester() }

  fun move(to: Int) {
    view.performHapticFeedback(LIGHT_TAP)
    reels.values.forEach(Reel::finish)
    onMove(to)
  }

  LaunchedEffect(active, set.id) { if (active) focus.requestFocus() }

  Page(
    Modifier
      .onRotaryScrollEvent {
        // The count is in the time's place while it runs, so the bezel has nothing to turn.
        if (stopwatch == null) reels.getValue(field).turned(it.verticalScrollPixels / PIXELS_PER_STEP)
        true
      }
      .focusRequester(focus)
      .focusable(),
  ) {
    if (measured) HeartBand(resting = false)
    // Under the name, which its touches reach up over: a name that's covered isn't read out.
    About(set, exercise, at, shownIn, rest, onRest)
    Line(
      { exerciseName(exercise.name, it) },
      size = 15f,
      room = 138.dp,
      modifier = Modifier.align(Alignment.TopCenter).offset(y = 25.dp),
    )
    if (stopwatch != null) {
      Counting(stopwatch, set.timeToReach())
    } else {
      Dials(reels, field, timed, shownIn) { onChoose(set.id to it) }
      if (timed) {
        Pill(
          onClick = {
            view.performHapticFeedback(LIGHT_TAP)
            reels.values.forEach(Reel::finish)
            Store.edit { it?.startStopwatch(at, System.currentTimeMillis()) }
          },
          width = PLAY_SIZE.dp,
          height = PLAY_SIZE.dp,
          modifier = Modifier.offset(PLAY_LEFT.dp, PLAY_TOP.dp),
          left = 7.dp,
          top = 14.dp,
          right = 14.dp,
          bottom = 14.dp,
        ) {
          Sign(R.drawable.ic_play, 14.5.dp, "Start stopwatch")
        }
      }
    }
    // The row reaches down and out to the edge of the screen, and a little up into the heart, which takes no touches.
    Row(
      Modifier.align(Alignment.TopCenter).offset(y = 152.dp),
      horizontalArrangement = Arrangement.spacedBy(7.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Pill({ move(index - 1) }, 30.dp, 30.dp, enabled = index > 0, left = 38.dp, top = 6.dp, right = 3.5.dp, bottom = 21.dp) {
        Sign(R.drawable.ic_back, 11.5.dp, "Previous set")
      }
      Pill(
        onClick = {
          val now = System.currentTimeMillis()
          reels.values.forEach(Reel::finish)
          val held = Store.workout.value?.takeIf { it.has(at) }?.setAt(at) ?: return@Pill
          if (!set.done && stopwatch == null && !exercise.canCheck(held)) {
            // Nothing to log yet: the bezel goes to what's missing.
            view.performHapticFeedback(WARNING)
            onChoose(set.id to if (timed) Field.Seconds else Field.Reps)
            return@Pill
          }
          // Stopped before its first second, the stopwatch goes and the set isn't checked.
          val checks = !set.done && stopwatch?.elapsed(now) != 0
          view.performHapticFeedback(if (checks) SUCCESS else LIGHT_TAP)
          Store.edit { current ->
            when {
              stopwatch != null -> current?.stopStopwatch(now)
              set.done -> current?.uncomplete(at, now)
              else -> current?.complete(at, now)
            }
          }
        },
        width = 54.dp,
        height = 32.dp,
        color = if (set.done) Back else Main,
        left = 3.5.dp,
        top = 4.dp,
        right = 3.5.dp,
        bottom = 20.dp,
      ) {
        // While the stopwatch counts, the one way on is to stop it, which checks the set.
        when {
          stopwatch != null -> Sign(R.drawable.ic_stop, 12.5.dp, "Stop")
          set.done -> Sign(R.drawable.ic_undo, 14.dp, "Undo")
          else -> Sign(R.drawable.ic_check, 16.dp, "Done")
        }
      }
      Pill({ move(index + 1) }, 30.dp, 30.dp, enabled = index < order.lastIndex, left = 3.5.dp, top = 6.dp, right = 38.dp, bottom = 21.dp) {
        Sign(R.drawable.ic_forward, 11.5.dp, "Next set")
      }
    }
    PageDots(SET_PAGE)
  }
}

/** The dial of one of a set's numbers. A hand turns the set with it; another set, or a change from elsewhere, rolls it there. */
@Composable
private fun rememberReel(at: SetAt, id: String, field: Field, unit: String, view: View): Reel {
  val scope = rememberCoroutineScope()
  // From the store itself: what's composed is a moment behind it, and would turn a quick hand's dial back.
  fun held(workout: Workout?) =
    workout?.takeIf { it.has(at) && it.setAt(at).id == id }?.let { it.setAt(at).dial(field, it.exercises[at.exercise], unit) }

  val reel = remember { Reel(held(Store.workout.value) ?: Dial(null, 1.0), scope) }
  SideEffect {
    reel.step = { up ->
      Store.edit(atOnce = false) { it?.turned(at, field, up, unit, System.currentTimeMillis()) }
      view.performHapticFeedback(LIGHT_TICK)
      held(Store.workout.value) ?: reel.dial
    }
  }
  LaunchedEffect(id, unit) {
    held(Store.workout.value)?.let(reel::rollTo)
    Store.workout.collect { now -> held(now)?.let(reel::follow) }
  }
  return reel
}

/** Which set it is, with a tick once it's done, and last time's result. */
@Composable
private fun BoxScope.About(set: SetRow, exercise: ExerciseRow, at: SetAt, unit: String, rest: (() -> Long)?, onRest: () -> Unit) {
  val accent = LocalAccent.current.text
  val past = set.previous
  Row(
    Modifier.align(Alignment.TopCenter).offset(y = 44.dp).shrinksTo(ACROSS),
    horizontalArrangement = Arrangement.spacedBy(7.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (rest != null) {
      Row(
        Modifier.tap(left = 40.dp, top = 24.dp, right = 3.5.dp, bottom = 3.dp, shape = RoundedCornerShape(6.dp), onClick = onRest),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
      ) {
        Sign(R.drawable.ic_back, 10.dp, "Back to the rest", accent)
        RestLeft(rest, accent)
      }
    }
    if (set.done) Sign(R.drawable.ic_check, 11.dp, "Done", accent)
    Text(exercise.setLabel(at.set), style = type(12.5f, 16f), color = if (set.done) accent else Dim)
    if (past != null) {
      Text("Last ${formatValues(past.weightKg, past.reps, past.seconds, unit)}", style = type(12.5f, 16f), color = Dim)
    }
  }
}

@Composable
private fun RestLeft(left: () -> Long, color: Color) =
  Text(formatClock(left()), style = type(12.5f, 16f, FontWeight.SemiBold), color = color)

/** The stopwatch, counting up where the set's time was, and in the accent once it's reached that time. */
@Composable
private fun BoxScope.Counting(stopwatch: Stopwatch, target: Int?) {
  val now by rememberTime(from = stopwatch.startedAt)
  val seconds = stopwatch.elapsed(now)
  Column(Modifier.align(Alignment.TopCenter).offset(y = 67.5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Text(
      formatClock(seconds.toLong()),
      style = type(38f, 38f, spacing = -0.03f),
      color = if (target != null && seconds >= target) LocalAccent.current.text else Color.White,
      modifier = Modifier.tight(38f),
    )
    if (target != null) Text("of ${formatClock(target.toLong())}", style = type(12.5f, 16.5f), color = Dim)
  }
}

/** A workout started on the phone with nothing in it yet. Only the phone can add to it. */
@Composable
fun EmptyPage(workout: Workout, measured: Boolean) = Page {
  if (measured) HeartBand(resting = false)
  Column(Modifier.align(Alignment.TopCenter).offset(y = 34.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Line(plainly(workout.name), size = 15f, line = 21f, room = 144.dp)
    Elapsed(workout.startedAt, 34f)
    Text("Add exercises on your phone", style = type(12f, 18f), color = Dim)
  }
  PageDots(SET_PAGE)
}

/** How long the workout's run. */
@Composable
fun Elapsed(startedAt: Long, size: Float) {
  val now by rememberTime(from = startedAt)
  Text(formatClock((now - startedAt) / 1000), style = type(size, size + 5, FontWeight.SemiBold, spacing = -0.035f))
}

/**
 * The workout on the always-on display: the set it's at, in its place on the page. Nothing here counts
 * seconds, and a time that only moved each minute would read as the rest that's left.
 */
@Composable
fun StillPage(workout: Workout, at: SetAt?, unit: String, now: Long, beats: List<Beat>) = Page {
  if (beats.size >= 2) StillHeart(beats)
  if (at == null) {
    Column(Modifier.align(Alignment.TopCenter).offset(y = 65.dp), horizontalAlignment = Alignment.CenterHorizontally) {
      Line(plainly(workout.name), size = 15f, line = 20f, room = 160.dp, color = Asleep, weight = FontWeight.Medium)
      Text(formatMinutes(now - workout.startedAt), style = type(12.5f, 17.5f), color = AsleepDim)
    }
    return@Page
  }
  val exercise = workout.exercises[at.exercise]
  val shownIn = exercise.unitIn(unit)
  Line(
    { exerciseName(exercise.name, it, Asleep, AsleepDim, FontWeight.Medium) },
    size = 15f,
    room = 138.dp,
    modifier = Modifier.align(Alignment.TopCenter).offset(y = 25.dp),
  )
  Text(
    workout.glance(at, now),
    style = type(12.5f, 16f),
    color = AsleepDim,
    modifier = Modifier.align(Alignment.TopCenter).offset(y = 44.dp),
  )
  Box(Modifier.semantics { contentDescription = with(workout.setAt(at)) { formatValues(weightKg, reps, seconds, shownIn) } }) {
    StillNumbers(exercise.fields().associateWith { workout.setAt(at).dial(it, exercise, shownIn) }, shownIn)
  }
}
