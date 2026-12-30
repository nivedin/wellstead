package com.nivedin.dailygoals

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.wear.compose.foundation.AmbientMode
import androidx.wear.compose.foundation.AmbientModeManager
import androidx.wear.compose.foundation.AmbientTickEffect
import androidx.wear.compose.foundation.LocalAmbientModeManager
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.rememberAmbientModeManager
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** The workout's two pages: the set or the rest, and the whole of it. */
const val SET_PAGE = 0
const val OVERVIEW_PAGE = 1

/** How long a set and its rest take to give way to each other. */
private const val FADE = 220

private fun color(hex: String) = Color(android.graphics.Color.parseColor(hex))

/**
 * Whether the watch's system says when its always-on display takes over. An older one doesn't,
 * and there the app goes on as if always lit: the system covers it while the screen is dimmed.
 */
private val tellsAmbient = listOf("AmbientManager", "AmbientOptions", "AmbientComponentState")
  .all { runCatching { Class.forName("com.google.wear.services.ambient.$it") }.isSuccess }

@Composable
fun App() {
  val plan by Store.plan.collectAsState()
  val workout by Store.workout.collectAsState()
  val finished by Store.finished.collectAsState()
  val loaded by Store.loaded.collectAsState()
  val outdated by Store.outdated.collectAsState()
  val fill = plan?.fill ?: "#8C1D40"
  val text = plan?.text ?: "#E0607E"
  val accent = remember(fill, text) { Accent(text = color(text), fill = color(fill)) }

  // Asking for it is also what keeps the app on the always-on display, in place of the watch face.
  val ambient = if (tellsAmbient) rememberAmbientModeManager() else null
  val lit = ambient == null || ambient.currentAmbientMode is AmbientMode.Interactive

  MaterialTheme(ColorScheme(primary = accent.fill, onPrimary = Color.White, background = Color.Black, onBackground = Color.White)) {
    CompositionLocalProvider(LocalAmbientModeManager provides ambient, LocalLit provides lit, LocalAccent provides accent) {
      AppScaffold(timeText = { TimeOfDay() }) {
        when (val running = workout) {
          null -> if (outdated) Outdated() else if (loaded) Home(plan, finished)
          else -> WorkoutScreen(running, running.unit ?: plan?.unit ?: "kg", ambient)
        }
      }
    }
  }
}

@Composable
private fun WorkoutScreen(workout: Workout, unit: String, ambient: AmbientModeManager?) {
  val scope = rememberCoroutineScope()
  val lit = LocalLit.current
  val order = workout.order()
  val last = order.lastIndex.coerceAtLeast(0)
  val pager = rememberPagerState { 2 }
  val list = rememberScalingLazyListState()
  // A stopwatch left running is what to come back to, as after the app was closed.
  var page by remember(workout.id) {
    mutableIntStateOf((workout.stopwatchAt()?.let(order::indexOf) ?: workout.nextPage()).coerceAtMost(last))
  }
  // Rest covers the set until it's asked for, and the next rest covers it again.
  var editing by remember(workout.id) { mutableStateOf(false) }
  // The dial the bezel turns, and the set it was picked on. Kept here so it's still the one after the always-on display.
  var chosen by remember(workout.id) { mutableStateOf<Pair<String, Field>?>(null) }

  // Moves on when a set is checked, here or on the phone, and to Finish after the last.
  var done by remember(workout.id) { mutableIntStateOf(workout.doneCount) }
  LaunchedEffect(workout.doneCount) {
    if (workout.doneCount > done) {
      editing = false
      val next = workout.nextPage(page)
      if (next > last) {
        pager.animateScrollToPage(OVERVIEW_PAGE)
        list.animateScrollToItem(workout.exercises.size + 1)
      } else {
        page = next
      }
    }
    done = workout.doneCount
  }

  if (ambient != null && !lit) {
    // The pages leave with their clocks. The alarms still buzz, and where it was is kept for coming back.
    WristDown(workout, order.getOrNull(page.coerceAtMost(last)), unit, ambient)
    return
  }

  StopwatchSignal(workout)
  // While it's measured, the heart's room on a rest is kept whether or not there's a reading to show.
  val measuring by remember { Heart.state.map { it.workoutId }.distinctUntilChanged() }.collectAsState(Heart.state.value.workoutId)
  val measured = measuring == workout.id

  HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { index ->
    if (index == SET_PAGE) {
      val restEndsAt = workout.restEndsAt ?: 0L
      val now = rememberTime(from = restEndsAt, until = restEndsAt)
      // Not the time itself, which would draw the whole page again each second.
      val resting by remember(restEndsAt) { derivedStateOf { restEndsAt > now.value } }
      LaunchedEffect(resting) { if (!resting) editing = false }
      val ring = resting && !editing && order.isNotEmpty()
      // The clock stays at the top, as on every other screen: mid-set is when the time is wanted. It makes way for a rest's ring.
      val clock by animateFloatAsState(if (ring) 10f else 7f, tween(FADE))
      ScreenScaffold(timeText = { TimeOfDay(clock) }) {
        if (order.isEmpty()) return@ScreenScaffold EmptyPage(workout, measured)
        Crossfade(ring, animationSpec = tween(FADE)) { rest ->
          // The one that's going stays as it was: the set just checked, or the rest just skipped.
          val stays = rest == ring
          if (rest) {
            RestPage(lastWhile(stays, workout), page, now, unit, measured) { editing = true }
          } else {
            SetPage(
              workout,
              order,
              lastWhile(stays, page).coerceAtMost(last),
              onMove = { page = it },
              unit,
              measured,
              rest = if (lastWhile(stays, resting && editing)) ({ secondsLeft(restEndsAt, now.value) }) else null,
              onRest = { editing = false },
              active = stays && pager.currentPage == SET_PAGE,
              chosen = chosen,
              onChoose = { chosen = it },
            )
          }
        }
      }
    } else {
      Overview(workout, list) { exercise ->
        // An exercise the phone left with no sets has no page to open.
        page = workout.pageOf(exercise) ?: return@Overview
        // Asked for by name, so a rest in progress doesn't cover it.
        editing = (workout.restEndsAt ?: 0L) > System.currentTimeMillis()
        scope.launch { pager.animateScrollToPage(SET_PAGE) }
      }
    }
  }
}

/** The value, or what it was when last `live`. */
@Composable
private fun <T> lastWhile(live: Boolean, value: T): T {
  val held = remember { arrayOf<Any?>(value) }
  if (live) held[0] = value
  @Suppress("UNCHECKED_CAST")
  return held[0] as T
}

/**
 * The workout on the always-on display, in a few lit pixels. Whether it's resting, and the heart's
 * line, are looked at again when the minute turns, an alarm goes off or the workout changes, and not
 * as each reading comes: the screen is redrawn only then.
 */
@Composable
private fun WristDown(workout: Workout, at: SetAt?, unit: String, ambient: AmbientModeManager) {
  var minutes by remember { mutableIntStateOf(0) }
  ambient.AmbientTickEffect { minutes++ }
  val alarms by Store.alarms.collectAsState()
  val now = remember(minutes, alarms, workout) { System.currentTimeMillis() }
  // Up to the newest reading, which is as old as the sensor's last batch, and not once there's been none for a while.
  val beats = remember(minutes, alarms, workout) {
    val kept = Heart.state.value.takeIf { it.workoutId == workout.id }?.beats.orEmpty().window()
    if (now - (kept.lastOrNull()?.at ?: 0L) < 60_000) kept else emptyList()
  }
  ScreenScaffold { StillPage(workout, at, unit, now, beats) }
}

/** Says when the stopwatch reaches its set's time, on whichever page of the workout is showing. */
@Composable
private fun StopwatchSignal(workout: Workout) {
  val stopwatch = workout.stopwatch ?: return
  val target = workout.stopwatchTarget() ?: return
  val context = LocalContext.current
  val now by rememberTime(from = stopwatch.startedAt)
  var seen by remember(stopwatch) { mutableIntStateOf(stopwatch.elapsed(now)) }
  LaunchedEffect(now) {
    val elapsed = stopwatch.elapsed(now)
    if (justReached(target, seen, elapsed)) StopwatchAlarm.reached(context, stopwatch)
    seen = elapsed
  }
}
