package com.nivedin.dailygoals

import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.State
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.itemsIndexed
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.sign

private val Muted = Color(0xFFA0A2AA)
private val Surface = Color(0xFF1F1F22)
private val Line = Color(0xFF3A3A3F)
private val WheelRow = 26.dp
private const val SECONDS_STEP = 5

// Below this, as on a 40mm watch, the round edge cuts into a full-size layout.
private const val COMPACT_HEIGHT_DP = 210
private const val SET_PAGE = 0
private const val OVERVIEW_PAGE = 1

// Turning the bezel by a notch sends about this many pixels.
private const val PIXELS_PER_STEP = 30f

private fun color(hex: String) = Color(android.graphics.Color.parseColor(hex))

@Composable
fun App() {
  val plan by Store.plan.collectAsState()
  val workout by Store.workout.collectAsState()
  val finished by Store.finished.collectAsState()
  val loaded by Store.loaded.collectAsState()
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

  MaterialTheme(colorScheme = colors) {
    AppScaffold {
      when (val running = workout) {
        null -> if (loaded) Home(plan, fullHistory(plan?.history.orEmpty(), plan?.takenIn.orEmpty(), finished), text)
        else -> WorkoutScreen(running, plan?.unit ?: "kg", text, fill)
      }
    }
  }
}

@Composable
private fun Home(plan: Plan?, history: List<HistoryEntry>, accent: Color) {
  // Held here so coming back from a workout returns to the same place in the list.
  val list = rememberScalingLazyListState()
  var openId by remember { mutableStateOf<String?>(null) }
  val entry = history.firstOrNull { it.id == openId }

  if (entry != null) {
    SwipeBack({ openId = null }) { HistoryDetail(entry, plan?.unit ?: "kg", accent) }
  } else {
    Templates(list, plan, history) { openId = it.id }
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
            onClick = { Store.copy(entry) },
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
            } + formatValues(set.weightKg, set.reps, set.seconds, unit),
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
  history: List<HistoryEntry>,
  onOpen: (HistoryEntry) -> Unit,
) {
  val now = System.currentTimeMillis()
  val templates = plan?.templates.orEmpty()
  val upNext = plan?.upNext?.planned ?: templates.firstOrNull { it.id == plan?.upNext?.templateId }

  ScreenScaffold(scrollState = list) { padding ->
    ScalingLazyColumn(state = list, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
      if (templates.isEmpty()) {
        item { Text("Open Daily Goals on your phone", color = Muted, textAlign = TextAlign.Center) }
      }
      if (upNext != null) {
        item { ListHeader { Text("Up Next") } }
        item {
          Button(
            onClick = { Store.start(upNext) },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(upNext.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            secondaryLabel = {
              Text(
                plan?.upNext?.reason ?: upNext.exercises.joinToString { it.name },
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
          onClick = { Store.start(template) },
          modifier = Modifier.fillMaxWidth(),
          label = { Text(template.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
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
          label = { Text(entry.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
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
          SyncState.APP_CLOSED -> "Open Daily Goals on your phone"
        },
        textAlign = TextAlign.Center,
        maxLines = 2,
        modifier = Modifier.fillMaxWidth(),
      )
    },
  )
}

@Composable
private fun WorkoutScreen(workout: Workout, unit: String, accent: Color, fill: Color) {
  val scope = rememberCoroutineScope()
  val order = workout.order()
  val last = order.lastIndex.coerceAtLeast(0)
  val pager = rememberPagerState { 2 }
  val list = rememberScalingLazyListState()
  var page by remember(workout.id) { mutableIntStateOf(workout.nextPage().coerceAtMost(last)) }
  var heartRate by remember { mutableStateOf<Int?>(null) }

  // Moves on when a set is checked, here or on the phone, and to Finish after the last.
  var done by remember(workout.id) { mutableIntStateOf(workout.doneCount) }
  LaunchedEffect(workout.doneCount) {
    if (workout.doneCount > done) {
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

  HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { index ->
    if (index == SET_PAGE) {
      val restEndsAt = workout.restEndsAt ?: 0L
      val now = rememberTime(from = restEndsAt, until = restEndsAt)
      ScreenScaffold(timeText = {}) {
        when {
          restEndsAt > now.value -> RestPage(workout, page, restEndsAt, now, unit, accent)
          order.isNotEmpty() -> SetPage(
            workout,
            order,
            page.coerceAtMost(last),
            onMove = { page = it },
            unit,
            accent,
            fill,
            heartRate,
            onHeartRate = { heartRate = it },
            active = pager.currentPage == SET_PAGE,
          )
        }
      }
    } else {
      Overview(workout, list, accent) { exercise ->
        page = workout.pageOf(exercise)
        scope.launch { pager.animateScrollToPage(SET_PAGE) }
      }
    }
  }
}

private enum class Field(val label: String) { Weight(""), Reps("Reps"), Seconds("Sec") }

private fun fieldsOf(kind: String) = when (kind) {
  "weight_reps" -> listOf(Field.Weight, Field.Reps)
  "duration" -> listOf(Field.Seconds)
  else -> listOf(Field.Reps)
}

private fun setLabel(workout: Workout, at: SetAt): String {
  val sets = workout.exercises[at.exercise].sets
  val set = sets[at.set]
  return when (set.tag) {
    "warmup" -> "Warm-up"
    "drop" -> "Drop Set"
    "failure" -> "To Failure"
    else -> {
      val working = sets.filter { it.tag == "normal" }
      "${working.indexOf(set) + 1}/${working.size}"
    }
  }
}

/** What a wheel shows and how it moves, in the display unit. */
private class Dial(val value: Double?, val step: Double, val format: (Double) -> String) {
  val shown = value?.let(format) ?: "–"
  val above = value?.let { it - step }?.takeIf { it >= 0 }?.let(format)
  val below = (value ?: 0.0).plus(step).let(format)
}

private fun dialOf(field: Field, set: SetRow, exercise: ExerciseRow, unit: String) = when (field) {
  Field.Weight -> Dial(set.weightKg?.let { displayWeight(it, unit) }, exercise.step, ::formatNumber)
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
  heartRate: Int?,
  onHeartRate: (Int) -> Unit,
  active: Boolean,
) {
  val view = LocalView.current
  val at = order[index]
  val exercise = workout.exercises[at.exercise]
  val set = workout.setAt(at)
  val fields = fieldsOf(exercise.kind)
  var field by remember(set.id) { mutableStateOf(fields.first()) }
  var turned by remember { mutableFloatStateOf(0f) }
  val focus = remember { FocusRequester() }
  val compact = LocalConfiguration.current.screenHeightDp < COMPACT_HEIGHT_DP
  val roundSize = if (compact) 32.dp else 36.dp

  fun adjust(which: Field, up: Boolean) {
    val now = System.currentTimeMillis()
    Store.edit(atOnce = false) { current ->
      current?.withSet(at, now) {
        when (which) {
          Field.Weight -> it.copy(weightKg = stepWeight(it.weightKg, exercise.step, up, unit))
          Field.Reps -> it.copy(reps = ((it.reps ?: 0) + if (up) 1 else -1).coerceAtLeast(0))
          Field.Seconds -> it.copy(
            seconds = ((it.seconds ?: 0) + if (up) SECONDS_STEP else -SECONDS_STEP).coerceAtLeast(0),
          )
        }
      }
    }
    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
  }

  ReadHeartRate(onHeartRate)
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
    PageDots(SET_PAGE)
    Spacer(Modifier.height(2.dp))
    Text(
      exercise.name,
      fontSize = 14.sp,
      fontWeight = FontWeight.SemiBold,
      maxLines = 1,
      modifier = Modifier.padding(horizontal = 16.dp).scrollingName(),
    )
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      Text(setLabel(workout, at), fontSize = 12.sp, color = Muted)
      Icon(
        painterResource(R.drawable.ic_heart),
        contentDescription = "Heart rate",
        tint = accent,
        modifier = Modifier.size(12.dp),
      )
      Text(heartRate?.toString() ?: "–", fontSize = 12.sp, color = Muted)
    }
    Spacer(Modifier.height(2.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      fields.forEach { each ->
        Wheel(
          label = if (each == Field.Weight) unit.replaceFirstChar(Char::uppercase) else each.label,
          dial = dialOf(each, set, exercise, unit),
          selected = each == field,
          accent = accent,
          width = if (fields.size == 1) 96.dp else 76.dp,
          height = if (compact) 54.dp else 62.dp,
          onSelect = { field = each },
          onStep = { up -> adjust(each, up) },
        )
      }
    }
    Spacer(Modifier.height(3.dp))
    Hint(set, exercise, unit, accent, at)
    Spacer(Modifier.height(3.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      RoundButton(R.drawable.ic_back, "Previous set", index > 0, Surface, roundSize) { onMove(index - 1) }
      Box(
        modifier = Modifier
          .size(width = if (compact) 56.dp else 66.dp, height = roundSize + 2.dp)
          .clip(CircleShape)
          .background(fill)
          .clickable {
            val now = System.currentTimeMillis()
            view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
            Store.edit { current -> if (set.done) current?.uncomplete(at, now) else current?.complete(at, now) }
          },
        contentAlignment = Alignment.Center,
      ) {
        Icon(
          painterResource(if (set.done) R.drawable.ic_undo else R.drawable.ic_check),
          contentDescription = if (set.done) "Undo" else "Done",
          tint = Color.White,
          modifier = Modifier.size(24.dp),
        )
      }
      RoundButton(R.drawable.ic_forward, "Next set", index < order.lastIndex, Surface, roundSize) { onMove(index + 1) }
    }
  }
}

@Composable
private fun PageDots(current: Int) {
  Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    repeat(2) {
      Box(Modifier.size(6.dp).clip(CircleShape).background(if (it == current) Color.White else Muted.copy(alpha = 0.5f)))
    }
  }
}

/** Last time's result, or the target to try, which a tap fills in. */
@Composable
private fun Hint(set: SetRow, exercise: ExerciseRow, unit: String, accent: Color, at: SetAt) {
  val target = exercise.target?.takeIf { !set.done && set.tag == "normal" && !it.matches(set) }
  val past = set.previous
  val text = when {
    target != null -> "Try ${formatValues(target.weightKg, target.reps, target.seconds, unit)}"
    past != null -> "Last ${formatValues(past.weightKg, past.reps, past.seconds, unit)}"
    else -> ""
  }
  Text(
    text,
    fontSize = 12.sp,
    fontWeight = FontWeight.SemiBold,
    color = if (target != null) accent else Muted,
    maxLines = 1,
    modifier = Modifier.clickable(enabled = target != null) {
      val now = System.currentTimeMillis()
      Store.edit { current ->
        current?.withSet(at, now) {
          it.copy(
            weightKg = target?.weightKg ?: it.weightKg,
            reps = target?.reps ?: it.reps,
            seconds = target?.seconds ?: it.seconds,
          )
        }
      }
    },
  )
}

@Composable
private fun RoundButton(
  icon: Int,
  description: String,
  enabled: Boolean,
  background: Color,
  size: Dp,
  onClick: () -> Unit,
) {
  Box(
    modifier = Modifier
      .size(size)
      .alpha(if (enabled) 1f else 0.35f)
      .clip(CircleShape)
      .background(background)
      .clickable(enabled = enabled, onClick = onClick),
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
        WheelText(dial.above.orEmpty(), 13, tint.copy(alpha = 0.4f))
        WheelText(dial.shown, 26, tint, FontWeight.Bold)
        WheelText(dial.below, 13, tint.copy(alpha = 0.4f))
      }
    }
  }
}

@Composable
private fun WheelText(text: String, size: Int, color: Color, weight: FontWeight = FontWeight.Normal) {
  Box(Modifier.height(if (size > 20) 32.dp else 20.dp), contentAlignment = Alignment.Center) {
    Text(text, fontSize = size.sp, fontWeight = weight, color = color, maxLines = 1)
  }
}

@Composable
private fun RestPage(workout: Workout, page: Int, endsAt: Long, now: State<Long>, unit: String, accent: Color) {
  val total = (workout.restSeconds ?: 1) * 1000f
  val seconds = ceil((endsAt - now.value).coerceAtLeast(0) / 1000.0).toInt()
  val next = workout.order().getOrNull(page)?.takeIf { !workout.setAt(it).done }

  Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    CircularProgressIndicator(
      progress = { ((endsAt - now.value) / total).coerceIn(0f, 1f) },
      modifier = Modifier.fillMaxSize(),
    )
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
      Text(
        "%d:%02d".format(seconds / 60, seconds % 60),
        fontSize = 38.sp,
        fontWeight = FontWeight.Bold,
        color = accent,
      )
      if (next != null) {
        val set = workout.setAt(next)
        Text(
          "${workout.exercises[next.exercise].name} · ${formatValues(set.weightKg, set.reps, set.seconds, unit)}",
          fontSize = 12.sp,
          color = Muted,
          maxLines = 1,
          modifier = Modifier.width(136.dp).scrollingName(),
          textAlign = TextAlign.Center,
        )
      }
      Spacer(Modifier.height(8.dp))
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        RestButton("−15") { Store.edit { it?.adjustRest(-15, System.currentTimeMillis()) } }
        RestButton("+15") { Store.edit { it?.adjustRest(15, System.currentTimeMillis()) } }
      }
      Spacer(Modifier.height(4.dp))
      Text(
        "Skip",
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
          .clickable { Store.edit { it?.withRest(null, null, System.currentTimeMillis()) } }
          .padding(horizontal = 18.dp, vertical = 6.dp),
      )
    }
  }
}

@Composable
private fun RestButton(title: String, onClick: () -> Unit) {
  Box(
    modifier = Modifier
      .size(width = 58.dp, height = 34.dp)
      .clip(CircleShape)
      .background(Surface)
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center,
  ) {
    Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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

/** Runs a name too long to fit past twice each time the screen comes on, then keeps still. */
@Composable
private fun Modifier.scrollingName(): Modifier {
  val state by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
  return if (state.isAtLeast(Lifecycle.State.STARTED)) basicMarquee(iterations = 2) else this
}

@Composable
private fun Elapsed(startedAt: Long) {
  val now by rememberTime(from = startedAt)
  Text(elapsed((now - startedAt) / 1000), fontSize = 24.sp, fontWeight = FontWeight.Bold)
}

private fun elapsed(seconds: Long) =
  if (seconds >= 3600) "%d:%02d:%02d".format(seconds / 3600, seconds / 60 % 60, seconds % 60)
  else "%d:%02d".format(seconds / 60, seconds % 60)

@Composable
private fun Overview(
  workout: Workout,
  list: ScalingLazyListState,
  accent: Color,
  onOpen: (Int) -> Unit,
) {
  var discarding by remember { mutableStateOf(false) }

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
              onClick = { Store.finish() },
              modifier = Modifier.fillMaxWidth(),
              label = { Text("Finish", textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) },
            )
          }
          FilledTonalButton(
            onClick = { if (discarding) Store.discard() else discarding = true },
            modifier = Modifier.fillMaxWidth(),
            label = {
              Text(
                if (discarding) "Discard?" else "Discard",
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
