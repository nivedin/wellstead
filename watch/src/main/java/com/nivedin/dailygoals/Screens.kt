package com.nivedin.dailygoals

import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.absolutePadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.lifecycle.repeatOnLifecycle
import androidx.wear.compose.foundation.AmbientMode
import androidx.wear.compose.foundation.AmbientModeManager
import androidx.wear.compose.foundation.AmbientTickEffect
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.LocalAmbientModeManager
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.itemsIndexed
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.rememberAmbientModeManager
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.LocalTextStyle
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.sign
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val Muted = Color(0xFFA0A2AA)
private val Surface = Color(0xFF1F1F22)
private val Line = Color(0xFF3A3A3F)
private val WheelRow = 26.dp
private const val SECONDS_STEP = 5

// Below this, as on a 40mm watch, the round edge cuts into a full-size layout.
private const val COMPACT_HEIGHT_DP = 210

// The rest page with the heart's card is taller: full size, it needs this much, or the −15 and +15
// reach into the ring. A 40mm Galaxy Watch7 may report 210 or more, so the rest page and its card
// go by this instead.
private val REST_ROOM = 230.dp
private const val SET_PAGE = 0

// What the page dots took at the top of the set's page, where the clock is now.
private val CLOCK_ROOM = 8.dp
private const val OVERVIEW_PAGE = 1

// Turning the bezel by a notch sends about this many pixels.
private const val PIXELS_PER_STEP = 30f

// How long a sliding name rests at its start, to be read from the beginning.
private const val NAME_PAUSE = 1500

// The least a finger can be asked to hit. Controls drawn smaller take touches out to this.
private val Touch = 48.dp

// The set's page is laid out to the dp, so its type grows this far with the system's and no further.
private const val MOST_FONT_SCALE = 1.1f

// The phone's haptics, in what a watch has: SPEC.md, "Motion and haptics".
private const val LIGHT_TAP = HapticFeedbackConstants.KEYBOARD_TAP
private const val LIGHT_TICK = HapticFeedbackConstants.CLOCK_TICK
private const val SUCCESS = HapticFeedbackConstants.CONFIRM
private const val WARNING = HapticFeedbackConstants.REJECT

private fun color(hex: String) = Color(android.graphics.Color.parseColor(hex))

/**
 * Whether the screen is fully on. On the always-on display it's dimmed and redrawn about once a
 * minute, so nothing may animate or count seconds there.
 */
private val LocalLit = compositionLocalOf { true }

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
  val fill = color(plan?.fill ?: "#8C1D40")
  val text = color(plan?.text ?: "#E0607E")
  val colors = ColorScheme(
    primary = fill,
    onPrimary = Color.White,
    primaryContainer = fill,
    onPrimaryContainer = Color.White,
    surfaceContainer = Surface,
    onSurface = Color.White,
    onSurfaceVariant = Muted,
    background = Color.Black,
    onBackground = Color.White,
  )

  // Asking for it is also what keeps the app on the always-on display, in place of the watch face.
  val ambient = if (tellsAmbient) rememberAmbientModeManager() else null
  val lit = ambient == null || ambient.currentAmbientMode is AmbientMode.Interactive

  MaterialTheme(colorScheme = colors) {
    CompositionLocalProvider(LocalAmbientModeManager provides ambient, LocalLit provides lit) {
      AppScaffold {
        when (val running = workout) {
          null -> if (outdated) Outdated() else if (loaded) Home(plan, finished, text)
          else -> WorkoutScreen(running, running.unit ?: plan?.unit ?: "kg", text, fill, ambient)
        }
      }
    }
  }
}

/** The phone's app sends a newer plan than this app reads, so there's nothing here it can show. */
@Composable
private fun Outdated() {
  Box(Modifier.fillMaxSize().padding(horizontal = 24.dp), contentAlignment = Alignment.Center) {
    Text("Update the watch app", color = Muted, textAlign = TextAlign.Center)
  }
}

@Composable
private fun Home(plan: Plan?, finished: List<Workout>, accent: Color) {
  // Held here so coming back from a workout returns to the same place in the list.
  val list = rememberScalingLazyListState()
  var openId by remember { mutableStateOf<String?>(null) }
  val history = fullHistory(plan?.history.orEmpty(), plan?.takenIn.orEmpty(), finished)
  val entry = history.firstOrNull { it.id == openId }

  if (entry != null) {
    SwipeBack({ openId = null }) { HistoryDetail(entry, plan?.unit ?: "kg", accent) }
  } else {
    Templates(list, plan, finished, history) { openId = it.id }
  }
}

/** The app turns off the system's swipe for the workout's pages, so these pages bring it back. */
@Composable
private fun SwipeBack(onBack: () -> Unit, content: @Composable () -> Unit) {
  BackHandler(onBack = onBack)
  BasicSwipeToDismissBox(onDismissed = onBack) { isBackground ->
    if (isBackground) Box(Modifier.fillMaxSize().background(Color.Black)) else content()
  }
}

@Composable
private fun HistoryDetail(entry: HistoryEntry, unit: String, accent: Color) {
  val view = LocalView.current
  val list = rememberScalingLazyListState()
  val summary = "${formatMinutes(entry.endedAt - entry.startedAt)} · ${setsLabel(entry.setCount)}"

  ScreenScaffold(scrollState = list) { padding ->
    ScalingLazyColumn(state = list, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
      item {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          Text(
            entry.name,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
          )
          Text(dayLabel(entry.startedAt, System.currentTimeMillis()), fontSize = 12.sp, color = Muted)
        }
      }
      item {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          if (entry.volumeKg > 0) {
            Text(formatVolume(entry.volumeKg, unit), fontSize = 22.sp, fontWeight = FontWeight.Bold)
          }
          Text(summary, fontSize = 12.sp, color = Muted)
          if (entry.recordCount > 0) {
            val label = if (entry.recordCount == 1) "1 PR" else "${entry.recordCount} PRs"
            Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = accent)
          }
        }
      }
      if (entry.exercises.isNotEmpty()) {
        item {
          Button(
            onClick = {
              view.performHapticFeedback(LIGHT_TAP)
              Store.copy(entry)
            },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("Copy Workout", textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) },
          )
        }
      }
      entry.exercises.forEach { exercise ->
        item {
          Text(
            exercise.name,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp, start = 12.dp, end = 12.dp),
          )
        }
        items(exercise.sets) { set ->
          Text(
            when (set.tag) {
              "warmup" -> "W  "
              "drop" -> "D  "
              "failure" -> "F  "
              else -> ""
            } + formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)),
            fontSize = 14.sp,
            color = Muted,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
          )
        }
      }
    }
  }
}

@Composable
private fun Templates(
  list: ScalingLazyListState,
  plan: Plan?,
  finished: List<Workout>,
  history: List<HistoryEntry>,
  onOpen: (HistoryEntry) -> Unit,
) {
  val view = LocalView.current
  val now = System.currentTimeMillis()
  val templates = plan?.templates.orEmpty()
  val pick = plan?.upNextNow(now, finished)
  val upNext = pick?.planned ?: templates.firstOrNull { it.id == pick?.templateId }
  val start = { template: Template ->
    view.performHapticFeedback(LIGHT_TAP)
    Store.start(template)
  }

  ScreenScaffold(scrollState = list) { padding ->
    ScalingLazyColumn(state = list, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
      if (templates.isEmpty() && upNext == null) {
        val first = if (plan == null) "Open Wellstead on your phone" else "Make a template on your phone"
        item { Text(first, color = Muted, textAlign = TextAlign.Center) }
      }
      if (upNext != null) {
        item { ListHeader { Text("Up Next") } }
        item {
          Button(
            onClick = { start(upNext) },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(upNext.name, maxLines = 1, modifier = Modifier.scrollingName()) },
            secondaryLabel = {
              Text(
                pick?.reason ?: upNext.exercises.joinToString { it.name },
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
              )
            },
          )
        }
      }
      val others = templates.filter { it != upNext }
      if (others.isNotEmpty()) item { ListHeader { Text("Templates") } }
      items(others) { template ->
        FilledTonalButton(
          onClick = { start(template) },
          modifier = Modifier.fillMaxWidth(),
          label = { Text(template.name, maxLines = 1, modifier = Modifier.scrollingName()) },
          secondaryLabel = {
            Text(template.exercises.joinToString { it.name }, maxLines = 1, overflow = TextOverflow.Ellipsis)
          },
        )
      }
      item { SyncButton() }
      if (history.isNotEmpty()) item { ListHeader { Text("History") } }
      items(history, key = { it.id }) { entry ->
        FilledTonalButton(
          onClick = { onOpen(entry) },
          modifier = Modifier.fillMaxWidth(),
          label = { Text(entry.name, maxLines = 1, modifier = Modifier.scrollingName()) },
          secondaryLabel = {
            Column {
              Text("${dayLabel(entry.startedAt, now)} · ${setsLabel(entry.setCount)}", maxLines = 1)
              if (entry.exercises.isNotEmpty()) {
                Text(entry.firstExercises, maxLines = 2, overflow = TextOverflow.Ellipsis)
              }
            }
          },
        )
      }
    }
  }
}

@Composable
private fun SyncButton() {
  val sync by Store.sync.collectAsState()
  FilledTonalButton(
    onClick = Store::requestSync,
    modifier = Modifier.fillMaxWidth(),
    label = {
      Text(
        when (sync) {
          SyncState.IDLE -> "Sync"
          SyncState.SYNCING -> "Syncing"
          SyncState.SYNCED -> "Synced"
          SyncState.NO_PHONE -> "Phone not connected"
          SyncState.APP_CLOSED -> "Open Wellstead on your phone"
        },
        textAlign = TextAlign.Center,
        maxLines = 2,
        modifier = Modifier.fillMaxWidth(),
      )
    },
  )
}

@Composable
private fun WorkoutScreen(workout: Workout, unit: String, accent: Color, fill: Color, ambient: AmbientModeManager?) {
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
  // The wheel the bezel turns, and the set it was picked on. Kept here so it's still the one after the always-on display.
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
    AmbientPage(workout, order.getOrNull(page.coerceAtMost(last)), unit, ambient)
    return
  }

  StopwatchSignal(workout)
  val heart = rememberLiveHeart()
  // While it's measured, the heart's room is kept whether or not there's a reading to show.
  val measured = Heart.state.collectAsState().value.workoutId == workout.id

  HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { index ->
    if (index == SET_PAGE) {
      val restEndsAt = workout.restEndsAt ?: 0L
      val now = rememberTime(from = restEndsAt, until = restEndsAt)
      val resting = restEndsAt > now.value
      LaunchedEffect(resting) { if (!resting) editing = false }
      // The clock stays at the top, as on every other screen: mid-set is when the time is wanted.
      ScreenScaffold {
        SteadyType {
          when {
            order.isEmpty() -> EmptyPage(workout)
            resting && !editing -> RestPage(workout, page, restEndsAt, now, unit, accent, fill, heart, measured) {
              editing = true
            }
            else -> SetPage(
              workout,
              order,
              page.coerceAtMost(last),
              onMove = { page = it },
              unit,
              accent,
              fill,
              heart,
              measured,
              rest = if (resting) secondsLeft(restEndsAt, now.value) else null,
              onRest = { editing = false },
              active = pager.currentPage == SET_PAGE,
              chosen = chosen,
              onChoose = { chosen = it },
            )
          }
        }
      }
    } else {
      Overview(workout, list, accent) { exercise ->
        // An exercise the phone left with no sets has no page to open.
        page = workout.pageOf(exercise) ?: return@Overview
        // Asked for by name, so a rest in progress doesn't cover it.
        editing = (workout.restEndsAt ?: 0L) > System.currentTimeMillis()
        scope.launch { pager.animateScrollToPage(SET_PAGE) }
      }
    }
  }
}

/**
 * The workout on the always-on display: the set it's at, in a few lit pixels. Nothing here counts
 * seconds, and a time that only moved each minute would read as the rest that's left. Whether it's
 * resting is looked at again when the minute turns, an alarm goes off or the workout changes.
 */
@Composable
private fun AmbientPage(workout: Workout, at: SetAt?, unit: String, ambient: AmbientModeManager) {
  var minutes by remember { mutableIntStateOf(0) }
  ambient.AmbientTickEffect { minutes++ }
  val alarms by Store.alarms.collectAsState()
  val now = remember(minutes, alarms, workout) { System.currentTimeMillis() }
  // Taken as the minute turns, not as each reading comes: the screen is redrawn only then.
  val beats = remember(minutes, alarms, workout) {
    Heart.state.value.takeIf { it.workoutId == workout.id }?.beats.orEmpty().filter { it.at > now - HEART_WINDOW }
  }

  ScreenScaffold {
    Column(
      modifier = Modifier.fillMaxSize(),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.Center,
    ) {
      AmbientValues(workout, at, unit, now)
      if (beats.size >= 2) {
        Spacer(Modifier.height(8.dp))
        HeartCard(beats, until = now, compact = LocalConfiguration.current.screenHeightDp.dp < REST_ROOM, dim = true)
      }
    }
  }
}

/** The set it's at, or with none the workout's name and how long it's run. */
@Composable
private fun AmbientValues(workout: Workout, at: SetAt?, unit: String, now: Long) {
  Column(
    modifier = Modifier.padding(horizontal = 24.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    if (at == null) {
      Text(workout.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(formatMinutes(now - workout.startedAt), fontSize = 12.sp, color = Muted)
    } else {
      val exercise = workout.exercises[at.exercise]
      val set = workout.setAt(at)
      Text(exercise.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(workout.glance(at, now), fontSize = 12.sp, color = Muted, maxLines = 1)
      Text(
        formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)),
        fontSize = 26.sp,
        fontWeight = FontWeight.Medium,
        maxLines = 1,
      )
    }
  }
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

private fun secondsLeft(endsAt: Long, now: Long) = ceil((endsAt - now).coerceAtLeast(0) / 1000.0).toLong()

/** Holds the system's font size to what the set's page has room for, which on a small watch is none. */
@Composable
private fun SteadyType(content: @Composable () -> Unit) {
  val density = LocalDensity.current
  val most = if (LocalConfiguration.current.screenHeightDp < COMPACT_HEIGHT_DP) 1f else MOST_FONT_SCALE
  CompositionLocalProvider(
    LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(most)),
    content = content,
  )
}

/**
 * Takes touches this far beyond what's drawn, without taking the room: the screen has none to
 * spare, and a finger needs more than it shows. What follows is the part that's drawn.
 */
@Composable
private fun Modifier.tap(
  left: Dp = 0.dp,
  top: Dp = 0.dp,
  right: Dp = 0.dp,
  bottom: Dp = 0.dp,
  shape: Shape = CircleShape,
  enabled: Boolean = true,
  onClick: () -> Unit,
): Modifier {
  val touches = remember { MutableInteractionSource() }
  return this
    .layout { measurable, constraints ->
      val wide = left.roundToPx() + right.roundToPx()
      val tall = top.roundToPx() + bottom.roundToPx()
      val reached = measurable.measure(constraints.offset(wide, tall))
      layout(reached.width - wide, reached.height - tall) { reached.place(-left.roundToPx(), -top.roundToPx()) }
    }
    .clickable(touches, indication = null, enabled = enabled, onClick = onClick)
    .absolutePadding(left, top, right, bottom)
    .clip(shape)
    .indication(touches, LocalIndication.current)
}

/** A workout started on the phone with nothing in it yet. Only the phone can add to it. */
@Composable
private fun EmptyPage(workout: Workout) {
  Column(
    modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    Text(
      workout.name,
      fontSize = 14.sp,
      fontWeight = FontWeight.SemiBold,
      maxLines = 1,
      modifier = Modifier.scrollingName(),
    )
    Elapsed(workout.startedAt)
    Spacer(Modifier.height(8.dp))
    Text("Add exercises on your phone", fontSize = 12.sp, color = Muted, textAlign = TextAlign.Center)
  }
  PageDots(SET_PAGE)
}

private enum class Field(val label: String) { Weight(""), Reps("Reps"), Seconds("Sec") }

/** Bodyweight work has a weight once a set carries one: added, or help from a machine. */
private fun fieldsOf(exercise: ExerciseRow) = when {
  exercise.kind == "duration" -> listOf(Field.Seconds)
  exercise.kind == "weight_reps" || exercise.sets.any { (it.weightKg ?: 0.0) != 0.0 } -> listOf(Field.Weight, Field.Reps)
  else -> listOf(Field.Reps)
}

/** What a wheel shows and how it moves, in the display unit. */
private class Dial(val value: Double?, val step: Double, val format: (Double) -> String) {
  val shown = value?.let(format) ?: "–"
  val above = value?.let { it - step }?.takeIf { it >= 0 }?.let(format)
  val below = (value ?: 0.0).plus(step).let(format)
}

private fun dialOf(field: Field, set: SetRow, exercise: ExerciseRow, unit: String) = when (field) {
  Field.Weight -> {
    // The wheel turns through sizes; help from a machine keeps its minus.
    val shown = set.weightKg?.let { displayWeight(it, unit) }
    val help = (shown ?: 0.0) < 0
    Dial(shown?.let(::abs), exercise.step) { if (help) formatWeight(-it) else formatNumber(it) }
  }
  Field.Reps -> Dial(set.reps?.toDouble(), 1.0, ::formatNumber)
  Field.Seconds -> Dial(set.seconds?.toDouble(), SECONDS_STEP.toDouble(), ::formatNumber)
}

@Composable
private fun SetPage(
  workout: Workout,
  order: List<SetAt>,
  index: Int,
  onMove: (Int) -> Unit,
  unit: String,
  accent: Color,
  fill: Color,
  heart: LiveHeart?,
  measured: Boolean,
  rest: Long?,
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
  val fields = fieldsOf(exercise)
  val timed = exercise.kind == "duration" && !set.done
  val stopwatch = workout.stopwatch?.takeIf { timed && it.setId == set.id }
  val field = chosen?.takeIf { it.first == set.id }?.second?.takeIf { it in fields } ?: fields.first()
  var turned by remember { mutableFloatStateOf(0f) }
  val focus = remember { FocusRequester() }
  val compact = LocalConfiguration.current.screenHeightDp < COMPACT_HEIGHT_DP
  val roundSize = if (compact) 32.dp else 36.dp
  val wheelHeight = if (compact) 54.dp else 62.dp

  fun adjust(which: Field, up: Boolean) {
    // The count is in the time's place, so the bezel has nothing to turn.
    if (stopwatch != null) return
    val now = System.currentTimeMillis()
    Store.edit(atOnce = false) { current ->
      current?.withSet(at, now) {
        when (which) {
          Field.Weight -> it.copy(weightKg = stepWeight(it.weightKg, exercise.step, up, shownIn))
          Field.Reps -> it.copy(reps = ((it.reps ?: 0) + if (up) 1 else -1).coerceAtLeast(0))
          Field.Seconds -> it.copy(
            seconds = ((it.seconds ?: 0) + if (up) SECONDS_STEP else -SECONDS_STEP).coerceAtLeast(0),
          )
        }
      }
    }
    view.performHapticFeedback(LIGHT_TICK)
  }

  fun move(to: Int) {
    view.performHapticFeedback(LIGHT_TAP)
    onMove(to)
  }

  LaunchedEffect(active, set.id) { if (active) focus.requestFocus() }

  Column(
    modifier = Modifier
      .fillMaxSize()
      .padding(top = 8.dp, bottom = 8.dp, start = 14.dp, end = 14.dp)
      .onRotaryScrollEvent {
        turned += it.verticalScrollPixels
        if (abs(turned) >= PIXELS_PER_STEP) {
          adjust(field, turned > 0)
          turned = 0f
        }
        true
      }
      .focusRequester(focus)
      .focusable(),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    // The clock's room, at the top of the screen.
    Spacer(Modifier.height(CLOCK_ROOM))
    Text(
      exercise.name,
      fontSize = 14.sp,
      fontWeight = FontWeight.SemiBold,
      maxLines = 1,
      modifier = Modifier.padding(horizontal = 16.dp).scrollingName(),
    )
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      Text(exercise.setLabel(at.set), fontSize = 12.sp, color = Muted)
      FadingHeart(heart, keep = measured) {
        // Taller than the row's text, and given no more room than it: it reaches into the space around the lines above and below.
        Box(Modifier.layout { measurable, constraints ->
          val pill = measurable.measure(constraints)
          val room = minOf(pill.height, (if (compact) 15.dp else 17.dp).roundToPx())
          layout(pill.width, room) { pill.place(0, (room - pill.height) / 2) }
        }) {
          HeartPill(it, compact, line = !(compact && rest != null))
        }
      }
      if (rest != null) {
        // Back to the rest this set was opened over. The name above and the labels below take no touches.
        Text(
          formatClock(rest),
          fontSize = 12.sp,
          fontWeight = FontWeight.SemiBold,
          color = accent,
          modifier = Modifier
            .tap(left = 2.dp, top = 16.dp, right = 2.dp, bottom = 16.dp, onClick = onRest)
            .background(Surface)
            .padding(horizontal = 8.dp),
        )
      }
    }
    Spacer(Modifier.height(2.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
      if (stopwatch != null) {
        Counting(stopwatch, set.timeToReach(), accent, wheelHeight)
      } else {
        fields.forEach { each ->
          Wheel(
            label = if (each == Field.Weight) shownIn.replaceFirstChar(Char::uppercase) else each.label,
            dial = dialOf(each, set, exercise, shownIn),
            selected = each == field,
            accent = accent,
            width = if (fields.size == 1 && !timed) 96.dp else 76.dp,
            height = wheelHeight,
            onSelect = { onChoose(set.id to each) },
            onStep = { up -> adjust(each, up) },
          )
        }
        if (timed) {
          PlayButton(wheelHeight) {
            view.performHapticFeedback(LIGHT_TAP)
            Store.edit { it?.startStopwatch(at, System.currentTimeMillis()) }
          }
        }
      }
    }
    Hint(set, exercise, shownIn, accent, at)
    // The row reaches down and out to the edge of the screen, not up into the line above it.
    val below = Touch - roundSize
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      RoundButton(R.drawable.ic_back, "Previous set", index > 0, roundSize, left = below, right = 3.dp) {
        move(index - 1)
      }
      Box(
        modifier = Modifier
          .tap(left = 3.dp, right = 3.dp, bottom = below - 2.dp) {
            val now = System.currentTimeMillis()
            if (!set.done && stopwatch == null && !exercise.canCheck(set)) {
              // Nothing to log yet: the bezel goes to what's missing.
              view.performHapticFeedback(WARNING)
              onChoose(set.id to if (timed) Field.Seconds else Field.Reps)
              return@tap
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
          }
          .size(width = if (compact) 56.dp else 66.dp, height = roundSize + 2.dp)
          .background(fill),
        contentAlignment = Alignment.Center,
      ) {
        // While the stopwatch counts, the one way on is to stop it, which checks the set.
        val (icon, description) = when {
          stopwatch != null -> R.drawable.ic_stop to "Stop"
          set.done -> R.drawable.ic_undo to "Undo"
          else -> R.drawable.ic_check to "Done"
        }
        Icon(painterResource(icon), contentDescription = description, tint = Color.White, modifier = Modifier.size(24.dp))
      }
      RoundButton(R.drawable.ic_forward, "Next set", index < order.lastIndex, roundSize, left = 3.dp, right = below) {
        move(index + 1)
      }
    }
  }
  PageDots(SET_PAGE)
}

/** Starts the stopwatch. As big as the wheel beside it, for a hand about to be busy. */
@Composable
private fun PlayButton(height: Dp, onClick: () -> Unit) {
  Box(
    modifier = Modifier
      .size(width = 76.dp, height = height)
      .clip(RoundedCornerShape(14.dp))
      .background(Surface)
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center,
  ) {
    Icon(
      painterResource(R.drawable.ic_play),
      contentDescription = "Start stopwatch",
      tint = Color.White,
      modifier = Modifier.size(28.dp),
    )
  }
}

/** The stopwatch, counting up where the set's time was, and in the accent once it's reached that time. */
@Composable
private fun Counting(stopwatch: Stopwatch, target: Int?, accent: Color, height: Dp) {
  val now by rememberTime(from = stopwatch.startedAt)
  val seconds = stopwatch.elapsed(now)
  Column(horizontalAlignment = Alignment.CenterHorizontally) {
    Text(Field.Seconds.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = accent)
    Box(
      modifier = Modifier.size(width = 160.dp, height = height).border(1.dp, accent, RoundedCornerShape(14.dp)),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        seconds.toString(),
        fontSize = 34.sp,
        fontWeight = FontWeight.Bold,
        color = if (target != null && seconds >= target) accent else Color.White,
        maxLines = 1,
        // Digits of one width, so the count doesn't shift as it turns over.
        style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
      )
    }
  }
}

/** Which of the workout's two pages this is, at the foot of the screen: the clock has the top. They take no touches. */
@Composable
private fun PageDots(current: Int) {
  Box(Modifier.fillMaxSize().padding(bottom = 3.dp), contentAlignment = Alignment.BottomCenter) {
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      repeat(2) {
        Box(Modifier.size(5.dp).clip(CircleShape).background(if (it == current) Color.White else Muted.copy(alpha = 0.5f)))
      }
    }
  }
}

/** Last time's result, or the target to try, which a tap fills in. It takes the whole line between the wheels and the buttons. */
@Composable
private fun Hint(set: SetRow, exercise: ExerciseRow, unit: String, accent: Color, at: SetAt) {
  val view = LocalView.current
  val target = exercise.tryFor(set)
  val past = set.previous
  val text = when {
    target != null -> "Try ${formatValues(target.weightKg, target.reps, target.seconds, unit)}"
    past != null -> "Last ${formatValues(past.weightKg, past.reps, past.seconds, unit)}"
    else -> ""
  }
  // Only a target takes touches. Under "Last" the line stays out of the way of the buttons below it.
  val fill = if (target == null) Modifier else Modifier.tap {
    val now = System.currentTimeMillis()
    view.performHapticFeedback(LIGHT_TAP)
    Store.edit { current ->
      current?.withSet(at, now) {
        it.copy(
          weightKg = target.weightKg ?: it.weightKg,
          reps = target.reps ?: it.reps,
          seconds = target.seconds ?: it.seconds,
        )
      }
    }
  }
  Box(
    modifier = fill.height(22.dp).widthIn(min = 132.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      text,
      fontSize = 12.sp,
      fontWeight = FontWeight.SemiBold,
      color = if (target != null) accent else Muted,
      maxLines = 1,
    )
  }
}

@Composable
private fun RoundButton(
  icon: Int,
  description: String,
  enabled: Boolean,
  size: Dp,
  left: Dp,
  right: Dp,
  onClick: () -> Unit,
) {
  Box(
    modifier = Modifier
      .alpha(if (enabled) 1f else 0.35f)
      .tap(left = left, right = right, bottom = Touch - size, enabled = enabled, onClick = onClick)
      .size(size)
      .background(Surface),
    contentAlignment = Alignment.Center,
  ) {
    Icon(painterResource(icon), contentDescription = description, tint = Color.White, modifier = Modifier.size(20.dp))
  }
}

/** A value between its neighbours. The bezel turns the selected one; a drag turns any. */
@Composable
private fun Wheel(
  label: String,
  dial: Dial,
  selected: Boolean,
  accent: Color,
  width: Dp,
  height: Dp,
  onSelect: () -> Unit,
  onStep: (Boolean) -> Unit,
) {
  val density = LocalDensity.current
  val row = with(density) { WheelRow.toPx() }
  val roll = remember { Animatable(0f) }
  var shown by remember { mutableStateOf(dial.value ?: 0.0) }
  val step by rememberUpdatedState(onStep)
  val select by rememberUpdatedState(onSelect)
  val tint = if (selected) accent else Color.White

  LaunchedEffect(dial.value) {
    val value = dial.value ?: 0.0
    val direction = sign(value - shown).toFloat()
    shown = value
    if (direction != 0f) {
      roll.snapTo(direction * row)
      roll.animateTo(0f, tween(120))
    }
  }

  Column(horizontalAlignment = Alignment.CenterHorizontally) {
    Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = if (selected) accent else Muted)
    Box(
      modifier = Modifier
        .size(width = width, height = height)
        .clip(RoundedCornerShape(14.dp))
        .border(1.dp, if (selected) accent else Line, RoundedCornerShape(14.dp))
        .clickable(onClick = onSelect)
        .pointerInput(Unit) {
          var dragged = 0f
          detectVerticalDragGestures(
            onDragStart = {
              dragged = 0f
              select()
            },
          ) { change, amount ->
            change.consume()
            dragged += amount
            while (abs(dragged) >= row) {
              step(dragged < 0)
              dragged -= sign(dragged) * row
            }
          }
        },
      contentAlignment = Alignment.Center,
    ) {
      Column(
        modifier = Modifier.requiredHeight(72.dp).graphicsLayer { translationY = roll.value },
        horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        WheelText(dial.above.orEmpty(), 13, 20.dp, tint.copy(alpha = 0.4f))
        // A long weight, like 102.25, comes down in size to stay inside the wheel.
        WheelText(dial.shown, if (dial.shown.length < 5) 26 else if (dial.shown.length == 5) 22 else 18, 32.dp, tint, FontWeight.Bold)
        WheelText(dial.below, 13, 20.dp, tint.copy(alpha = 0.4f))
      }
    }
  }
}

@Composable
private fun WheelText(text: String, size: Int, height: Dp, color: Color, weight: FontWeight = FontWeight.Normal) {
  Box(Modifier.height(height), contentAlignment = Alignment.Center) {
    Text(text, fontSize = size.sp, fontWeight = weight, color = color, maxLines = 1)
  }
}

@Composable
private fun RestPage(
  workout: Workout,
  page: Int,
  endsAt: Long,
  now: State<Long>,
  unit: String,
  accent: Color,
  fill: Color,
  heart: LiveHeart?,
  measured: Boolean,
  onEdit: () -> Unit,
) {
  val view = LocalView.current
  val total = (workout.restSeconds ?: 1) * 1000f
  val next = workout.order().getOrNull(page)?.takeIf { !workout.setAt(it).done }
  val adjust = { seconds: Int ->
    view.performHapticFeedback(LIGHT_TICK)
    Store.edit { it?.adjustRest(seconds, System.currentTimeMillis()) }
  }

  BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    // From the room it has, not the screen's size class.
    val compact = maxHeight < REST_ROOM
    CircularProgressIndicator(
      progress = { ((endsAt - now.value) / total).coerceIn(0f, 1f) },
      modifier = Modifier.fillMaxSize(),
    )
    // Each control takes touches up to where the next one's begin. The heart's card takes none.
    Column(
      modifier = Modifier.fillMaxSize(),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.Center,
    ) {
      // The countdown between its two changes, as a round screen is widest across its middle.
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 6.dp)) {
        RestButton("−15", compact, outward = Side.Left) { adjust(-15) }
        Text(
          formatClock(secondsLeft(endsAt, now.value)),
          fontSize = if (compact) 28.sp else 32.sp,
          fontWeight = FontWeight.Bold,
          color = accent,
          maxLines = 1,
          style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
        )
        RestButton("+15", compact, outward = Side.Right) { adjust(15) }
      }
      if (next != null) {
        val set = workout.setAt(next)
        val exercise = workout.exercises[next.exercise]
        // The set that's next, which a tap opens to change while the rest runs on.
        Text(
          "${exercise.name} · ${formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit))}",
          fontSize = 12.sp,
          color = Muted,
          maxLines = 1,
          modifier = Modifier
            .tap(top = 4.dp, bottom = 4.dp, shape = RectangleShape, onClick = onEdit)
            .width(140.dp)
            .scrollingName(),
          textAlign = TextAlign.Center,
        )
      }
      Spacer(Modifier.height(if (compact) 4.dp else 6.dp))
      FadingHeart(heart, keep = measured) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          HeartCard(it.window, until = it.window.last().at, compact = compact)
          Spacer(Modifier.height(if (compact) 6.dp else 8.dp))
        }
      }
      Box(
        modifier = Modifier
          .tap(top = 6.dp, bottom = 9.dp) {
            view.performHapticFeedback(LIGHT_TAP)
            Store.edit { it?.withRest(null, null, System.currentTimeMillis()) }
          }
          .size(width = if (compact) 62.dp else 70.dp, height = if (compact) 30.dp else 34.dp)
          .background(fill),
        contentAlignment = Alignment.Center,
      ) {
        Text("Skip", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
      }
    }
  }
}

private enum class Side { Left, Right }

/** −15 or +15, round beside the countdown, taking touches out to a finger's size on the side away from it. */
@Composable
private fun RestButton(title: String, compact: Boolean, outward: Side, onClick: () -> Unit) {
  val size = if (compact) 32.dp else 36.dp
  val reach = (Touch - size) / 2
  Box(
    modifier = Modifier
      .tap(
        left = if (outward == Side.Left) reach * 2 else 0.dp,
        right = if (outward == Side.Right) reach * 2 else 0.dp,
        top = reach,
        bottom = reach,
        onClick = onClick,
      )
      .size(size)
      .background(Surface),
    contentAlignment = Alignment.Center,
  ) {
    Text(title, fontSize = if (compact) 12.sp else 13.sp, fontWeight = FontWeight.SemiBold)
  }
}

/**
 * The time, on each whole second counted from `from` up to `until`, so a countdown lands on zero
 * exactly. It only runs while the screen is on.
 */
@Composable
private fun rememberTime(from: Long, until: Long = Long.MAX_VALUE): State<Long> {
  val time = remember { mutableLongStateOf(System.currentTimeMillis()) }
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  LaunchedEffect(from, until) {
    lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
      while (true) {
        val now = System.currentTimeMillis()
        time.longValue = now
        if (now >= until) break
        delay(1000 - (now - from).mod(1000L))
      }
    }
  }
  return time
}

/** Slides a name too long to fit past, again and again while the screen is fully on. One that fits keeps still. */
@Composable
private fun Modifier.scrollingName(): Modifier {
  val state by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
  return if (LocalLit.current && state.isAtLeast(Lifecycle.State.STARTED)) {
    basicMarquee(iterations = Int.MAX_VALUE, repeatDelayMillis = NAME_PAUSE, initialDelayMillis = NAME_PAUSE)
  } else {
    this
  }
}

@Composable
private fun Elapsed(startedAt: Long) {
  val now by rememberTime(from = startedAt)
  Text(formatClock((now - startedAt) / 1000), fontSize = 24.sp, fontWeight = FontWeight.Bold)
}

@Composable
private fun Overview(
  workout: Workout,
  list: ScalingLazyListState,
  accent: Color,
  onOpen: (Int) -> Unit,
) {
  val view = LocalView.current
  val left = workout.setCount - workout.doneCount
  // Asked on the button itself. Checking another set takes the question back.
  var asking by remember(workout.doneCount) { mutableStateOf<Ending?>(null) }

  ScreenScaffold(scrollState = list) { padding ->
    ScalingLazyColumn(state = list, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
      item {
        Column(Modifier.padding(top = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
          Text(
            workout.name,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            modifier = Modifier.scrollingName(),
          )
          Elapsed(workout.startedAt)
        }
      }
      itemsIndexed(workout.exercises) { index, exercise ->
        val done = exercise.sets.count { it.done }
        FilledTonalButton(
          onClick = { onOpen(index) },
          modifier = Modifier.fillMaxWidth(),
          icon = { Ring(done, exercise.sets.size, accent) },
          label = { Text(exercise.name, maxLines = 2, overflow = TextOverflow.Ellipsis) },
          secondaryLabel = { Text("$done/${exercise.sets.size} Sets", maxLines = 1) },
        )
      }
      item {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          if (workout.doneCount > 0) {
            Button(
              onClick = {
                if (left == 0 || asking == Ending.Finish) {
                  view.performHapticFeedback(SUCCESS)
                  Store.finish()
                } else {
                  view.performHapticFeedback(LIGHT_TAP)
                  asking = Ending.Finish
                }
              },
              modifier = Modifier.fillMaxWidth(),
              label = {
                Text(
                  if (asking == Ending.Finish) "Finish? $left left" else "Finish",
                  textAlign = TextAlign.Center,
                  modifier = Modifier.fillMaxWidth(),
                )
              },
            )
          }
          FilledTonalButton(
            onClick = {
              if (asking == Ending.Discard) {
                view.performHapticFeedback(WARNING)
                Store.discard()
              } else {
                view.performHapticFeedback(LIGHT_TAP)
                asking = Ending.Discard
              }
            },
            modifier = Modifier.fillMaxWidth(),
            label = {
              Text(
                if (asking == Ending.Discard) "Discard?" else "Discard",
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
              )
            },
          )
        }
      }
    }
  }
}

/** The two ways out of a workout, each asked about once before it's taken. */
private enum class Ending { Finish, Discard }

/** Stands in for an exercise picture, and says how far along it is. */
@Composable
private fun Ring(done: Int, total: Int, accent: Color) {
  Box(Modifier.size(30.dp), contentAlignment = Alignment.Center) {
    Canvas(Modifier.fillMaxSize()) {
      val width = 3.dp.toPx()
      val inset = Offset(width / 2, width / 2)
      val area = Size(size.width - width, size.height - width)
      drawArc(Line, 0f, 360f, false, inset, area, style = Stroke(width))
      if (done > 0) {
        val sweep = 360f * done / total.coerceAtLeast(1)
        drawArc(accent, -90f, sweep, false, inset, area, style = Stroke(width, cap = StrokeCap.Round))
      }
    }
    if (total > 0 && done == total) {
      Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = accent, modifier = Modifier.size(16.dp))
    }
  }
}

// Heart rate's own red, kept apart from every accent so it never reads as one. The phone's dark `heart`,
// `heartHot` and `heartDeep` are the same.
private val HeartRed = Color(0xFFFF453A)
private val HeartHot = Color(0xFFFF6B6B)
private val HeartDeep = Color(0xFFE3172E)

private fun heartDescription(bpm: Int) = "Heart rate, $bpm beats per minute"

/**
 * Fades the heart rate in as it arrives and out as it goes, keeping the last one on screen while it
 * fades. With `keep`, as while the workout is measured, its room stays when there's no reading, so
 * nothing beside it moves as readings come and go: as when the screen lights on a watch that only
 * measures while it's lit. The room is the widest it takes, three digits.
 */
@Composable
private fun FadingHeart(heart: LiveHeart?, keep: Boolean, content: @Composable (LiveHeart) -> Unit) {
  var last by remember { mutableStateOf(heart) }
  SideEffect { if (heart != null) last = heart }
  val alpha by animateFloatAsState(
    if (heart != null) 1f else 0f,
    tween(150),
    finishedListener = { if (it == 0f) last = null },
  )
  val shown = heart ?: last
  if (shown == null && !keep) return
  Box(contentAlignment = Alignment.Center) {
    if (keep) {
      Box(Modifier.graphicsLayer { this.alpha = 0f }.clearAndSetSemantics {}) { content(HeldRoom) }
    }
    if (shown != null) Box(Modifier.graphicsLayer { this.alpha = alpha }) { content(shown) }
  }
}

/** What the heart's room is measured with: never drawn. */
private val HeldRoom = LiveHeart(188, listOf(Beat(0, 188)))

/** The heart, in heart rate's gradient over a soft glow, or as a dim outline on the always-on display. */
@Composable
private fun HeartGlyph(size: Dp, glow: Float, outline: Boolean = false) {
  if (outline) {
    Icon(painterResource(R.drawable.ic_heart_outline), null, tint = HeartRed.copy(alpha = 0.55f), modifier = Modifier.size(size))
    return
  }
  Icon(
    painterResource(R.drawable.ic_heart),
    contentDescription = null,
    tint = Color.White,
    modifier = Modifier
      .size(size)
      .drawBehind {
        val radius = this.size.minDimension
        drawCircle(Brush.radialGradient(listOf(HeartRed.copy(alpha = glow), Color.Transparent), radius = radius), radius)
      }
      .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
      .drawWithContent {
        drawContent()
        drawRect(Brush.verticalGradient(listOf(HeartHot, HeartRed, HeartDeep)), blendMode = BlendMode.SrcIn)
      },
  )
}

/** W1: the BPM and the last two minutes, in the set page's row. On a small screen beside a rest, without the line. */
@Composable
private fun HeartPill(heart: LiveHeart, compact: Boolean, line: Boolean) {
  val inset = if (compact) 6.dp else 7.dp
  Row(
    modifier = Modifier
      .clearAndSetSemantics { contentDescription = heartDescription(heart.bpm) }
      .height(if (compact) 20.dp else 23.dp)
      .clip(CircleShape)
      .background(Brush.horizontalGradient(listOf(Color(0xFF4A1018), Color(0xFF22070A))))
      .border(0.5.dp, HeartRed.copy(alpha = 0.2f), CircleShape)
      // The line has room of its own on its right.
      .padding(start = inset, end = if (line) inset - 2.dp else inset),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(if (compact) 3.5.dp else 4.dp),
  ) {
    HeartGlyph(if (compact) 9.5.dp else 10.5.dp, glow = 0.55f)
    Text(
      heart.bpm.toString(),
      fontSize = if (compact) 13.5.sp else 15.sp,
      fontWeight = FontWeight.SemiBold,
      color = Color.White,
      maxLines = 1,
      style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
    )
    if (line) {
      HeartLine(
        heart.window,
        until = heart.window.last().at,
        modifier = Modifier.size(width = if (compact) 27.dp else 34.dp, height = if (compact) 13.dp else 15.dp),
        width = 1.6.dp,
        fill = 0.75f,
        fade = 0.8f,
        dot = 2.dp,
        halo = 4.5.dp,
        top = 3.dp,
        bottom = 1.5.dp,
        end = 3.dp,
      )
    }
  }
}

/**
 * W2: the rest page's card, the BPM over the last two minutes with the lowest and highest marked.
 * On the always-on display (W3) the same card is an outline: no number, no fill, no range, so
 * nothing on it reads as live.
 */
@Composable
private fun HeartCard(beats: List<Beat>, until: Long, compact: Boolean, dim: Boolean = false) {
  val shape = RoundedCornerShape(if (compact) 14.dp else 16.dp)
  val bpm = beats.last().bpm
  Column(
    modifier = Modifier
      .fillMaxWidth(0.85f)
      .clearAndSetSemantics { if (!dim) contentDescription = heartDescription(bpm) }
      .clip(shape)
      .drawBehind {
        if (dim) return@drawBehind
        drawRect(Brush.verticalGradient(listOf(Color(0xFF45101A), Color(0xFF1E0609), Color(0xFF120406))))
        drawRect(
          Brush.radialGradient(
            listOf(HeartRed.copy(alpha = 0.42f), Color.Transparent),
            center = Offset(size.width * 0.1f, size.height * 0.18f),
            radius = (if (compact) 58.dp else 68.dp).toPx(),
          ),
        )
      }
      .border(0.75.dp, if (dim) Color.White.copy(alpha = 0.12f) else HeartRed.copy(alpha = 0.16f), shape)
      .padding(start = if (compact) 9.dp else 11.dp, end = if (compact) 9.dp else 11.dp, top = if (compact) 4.dp else 5.dp, bottom = 6.dp),
  ) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      HeartGlyph(if (compact) 13.dp else 16.dp, glow = 0.85f, outline = dim)
      if (!dim) {
        val size = if (compact) 21.sp else 25.sp
        Text(
          bpm.toString(),
          fontSize = size,
          lineHeight = size,
          fontWeight = FontWeight.SemiBold,
          color = Color.White,
          maxLines = 1,
          style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
          modifier = Modifier.alignByBaseline(),
        )
        Text(
          "BPM",
          fontSize = if (compact) 10.5.sp else 11.5.sp,
          fontWeight = FontWeight.SemiBold,
          color = Color.White.copy(alpha = 0.6f),
          modifier = Modifier.alignByBaseline(),
        )
      }
    }
    HeartLine(
      beats,
      until = until,
      modifier = Modifier.fillMaxWidth().height(if (compact) 24.dp else 26.dp),
      color = if (dim) HeartRed.copy(alpha = 0.5f) else HeartRed,
      width = if (dim) 1.2.dp else 2.dp,
      fill = if (dim) 0f else 0.75f,
      fade = if (dim) 0.5f else 0.6f,
      dot = if (dim) 0.dp else 2.7.dp,
      halo = 8.dp,
      guides = Color.White.copy(alpha = if (dim) 0.14f else 0.32f),
      labels = if (dim) null else Color.White.copy(alpha = 0.6f),
      paper = if (dim) null else if (compact) 5.dp else 6.dp,
      top = 3.dp,
      bottom = 3.dp,
      end = 4.dp,
    )
  }
}

/**
 * Real readings as straight lines over a red-to-clear area, the older ones fading out, the newest a
 * dot. A gap of more than `LIVE_GAP` is left a gap, and a reading alone is a dot: nothing is drawn
 * that wasn't measured. `until` is the right edge, two minutes after the left. The paper behind is
 * only a grid, never a waveform.
 */
@Composable
private fun HeartLine(
  beats: List<Beat>,
  until: Long,
  modifier: Modifier,
  width: Dp,
  fade: Float,
  top: Dp,
  bottom: Dp,
  end: Dp,
  color: Color = HeartRed,
  fill: Float = 0f,
  dot: Dp = 0.dp,
  halo: Dp = 0.dp,
  guides: Color? = null,
  labels: Color? = null,
  paper: Dp? = null,
) {
  val measurer = rememberTextMeasurer()
  Canvas(modifier.clearAndSetSemantics {}) {
    if (beats.isEmpty()) return@Canvas
    val (lo, hi) = heartScale(beats)
    val low = beats.minOf { it.bpm }
    val high = beats.maxOf { it.bpm }
    val style = TextStyle(color = labels ?: Color.Transparent, fontSize = 10.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = "tnum")
    val texts = if (labels == null) emptyList() else listOf(high, low).distinct().map { it to measurer.measure("$it", style) }
    val plot = size.width - (texts.maxOfOrNull { it.second.size.width + 5.dp.toPx() } ?: 0f)
    val right = plot - end.toPx()
    val topY = top.toPx()
    val bottomY = size.height - bottom.toPx()
    fun x(at: Long) = right * (1 - (until - at).toFloat() / HEART_WINDOW)
    fun y(bpm: Int) = bottomY - (bottomY - topY) * ((bpm - lo) / (hi - lo)).toFloat()

    if (paper != null) {
      // Fine squares, every fifth stronger, from the right edge, so the newest reading sits on a line.
      val pitch = paper.toPx()
      val stroke = 0.5.dp.toPx()
      var line = 0
      var at = plot
      while (at >= 0) {
        drawLine(HeartRed.copy(alpha = if (line % 5 == 0) 0.22f else 0.1f), Offset(at, 0f), Offset(at, size.height), stroke)
        at -= pitch
        line++
      }
      line = 0
      at = size.height
      while (at >= 0) {
        drawLine(HeartRed.copy(alpha = if (line % 5 == 0) 0.22f else 0.1f), Offset(0f, at), Offset(plot, at), stroke)
        at -= pitch
        line++
      }
    }
    if (guides != null) {
      val dotted = PathEffect.dashPathEffect(floatArrayOf(0.1.dp.toPx(), 3.2.dp.toPx()))
      listOf(high, low).distinct().forEach {
        drawLine(guides, Offset(0f, y(it)), Offset(plot, y(it)), 0.8.dp.toPx(), StrokeCap.Round, dotted)
      }
    }
    texts.forEach { (bpm, text) ->
      val place = (y(bpm) - text.size.height / 2f).coerceIn(0f, size.height - text.size.height)
      drawText(text, topLeft = Offset(size.width - text.size.width, place))
    }

    // The line and its area on a layer of their own, which the fade then clears from the left.
    drawContext.canvas.saveLayer(Rect(Offset.Zero, size), Paint())
    heartRuns(beats, LIVE_GAP).forEach { run ->
      val points = run.map { Offset(x(it.at), y(it.bpm)) }
      if (points.size == 1) {
        drawCircle(color, width.toPx(), points[0])
        return@forEach
      }
      val path = Path().apply {
        moveTo(points[0].x, points[0].y)
        points.drop(1).forEach { lineTo(it.x, it.y) }
      }
      if (fill > 0) {
        val area = Path().apply {
          moveTo(points[0].x, size.height)
          points.forEach { lineTo(it.x, it.y) }
          lineTo(points.last().x, size.height)
          close()
        }
        val alpha = color.alpha * fill
        drawPath(
          area,
          Brush.verticalGradient(
            listOf(color.copy(alpha = alpha), color.copy(alpha = alpha * 0.35f), color.copy(alpha = 0f)),
            startY = points.minOf { it.y },
            endY = size.height,
          ),
        )
      }
      drawPath(path, color, style = Stroke(width.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
    if (fade > 0) {
      drawRect(
        Brush.horizontalGradient(0f to Color.Black.copy(alpha = fade), 0.6f to Color.Transparent, endX = size.width),
        blendMode = BlendMode.DstOut,
      )
    }
    drawContext.canvas.restore()

    if (dot > 0.dp) {
      // A solid dot with a thin bright rim, not a ring: a ring reads as a target at wrist size.
      val newest = beats.last()
      val center = Offset(x(newest.at), y(newest.bpm))
      val haloPx = halo.toPx()
      if (haloPx > 0) {
        drawCircle(
          Brush.radialGradient(
            (dot.toPx() * 0.6f / haloPx) to color.copy(alpha = 0.6f),
            1f to color.copy(alpha = 0f),
            center = center,
            radius = haloPx,
          ),
          haloPx,
          center,
        )
      }
      drawCircle(Color.White, dot.toPx(), center)
      drawCircle(color, dot.toPx() * 0.7f, center)
    }
  }
}
