package com.nivedin.dailygoals

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.AutoCenteringParams
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyColumnDefaults
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text

/** With no workout running: what's next to start, then the templates, and what's been done. */
@Composable
fun Home(plan: Plan?, finished: List<Workout>) {
  // Held here so coming back from a workout returns to the same place in the list.
  val list = rememberScalingLazyListState(initialCenterItemIndex = 0)
  var openId by remember { mutableStateOf<String?>(null) }
  val history = fullHistory(plan?.history.orEmpty(), plan?.takenIn.orEmpty(), finished)
  val entry = history.firstOrNull { it.id == openId }

  if (entry != null) {
    // One finished here has no picture of its own yet, but its template's does.
    val body = entry.body ?: plan?.templates?.firstOrNull { it.id == entry.templateId }?.body
    SwipeBack({ openId = null }) { Past(entry, body, plan?.unit ?: "kg") }
  } else {
    Start(list, plan, finished, history) { openId = it.id }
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
private fun Start(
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
  val others = templates.filter { it != upNext }
  val start = { template: Template ->
    view.performHapticFeedback(LIGHT_TAP)
    Store.start(template)
  }

  ScreenScaffold(scrollState = list, timeText = { TimeOfDay(color = Color.White) }) {
    Rows(list, page = upNext != null || templates.isEmpty()) {
      if (upNext != null) {
        page { UpNext(upNext, pick?.reason ?: contents(upNext.exercises)) { start(upNext) } }
      } else if (templates.isEmpty()) {
        page { Nothing(if (plan == null) "Open Wellstead\non your phone" else "Make a template\non your phone") }
      }
      if (others.isNotEmpty()) item { Head("Templates") }
      items(others) { ListRow(it.name, contents(it.exercises)) { start(it) } }
      if (upNext != null || templates.isNotEmpty()) item { Sync() }
      if (history.isNotEmpty()) item { Head("History") }
      items(history, key = { it.id }) { entry ->
        ListRow(entry.name, "${dayLabel(entry.startedAt, now)} · ${setsLabel(entry.setCount)}", entry.firstExercises) { onOpen(entry) }
      }
    }
  }
}

/** What a workout's made of, in a line: `Deadlift, Row +3`. */
private fun contents(exercises: List<ExerciseRow>): String {
  val first = exercises.take(2).joinToString { splitName(it.name).first }
  return if (exercises.size > 2) "$first\u00A0+${exercises.size - 2}" else first
}

/** The next workout, over the part of the body it's for. */
@Composable
private fun BoxScope.UpNext(template: Template, why: String, onStart: () -> Unit) {
  Body(template.body)
  Column(Modifier.align(Alignment.TopCenter).offset(y = 77.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Text("Up Next", style = type(12.5f, 16f), color = Dim)
    Line(plainly(template.name), 29f, room = 178.dp, line = 34f, least = 0.69f, spacing = -0.035f)
    Line(plainly(why), 12.5f, room = 172.dp, line = 16f, color = Dim, weight = FontWeight.Medium, spacing = -0.01f)
  }
  Pill(
    onStart,
    84.dp,
    32.dp,
    Modifier.align(Alignment.TopCenter).offset(y = 154.dp),
    color = Main,
    left = 20.dp,
    top = 6.dp,
    right = 20.dp,
    bottom = 18.dp,
  ) {
    PillWord("Start", 14f)
  }
}

/** Nothing to start yet, and where to go for it. */
@Composable
private fun BoxScope.Nothing(say: String) {
  val sync by Store.sync.collectAsState()
  Mark(50f)
  Say(if (sync == SyncState.NO_PHONE) "Phone\nnot connected" else say, 89f)
  Pill(Store::requestSync, 90.dp, 32.dp, Modifier.align(Alignment.TopCenter).offset(y = 151.dp), left = 16.dp, top = 8.dp, right = 16.dp, bottom = 16.dp) {
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
      Sign(if (sync == SyncState.SYNCED) R.drawable.ic_check else R.drawable.ic_sync, 12.dp)
      PillWord(if (sync == SyncState.SYNCING) "Syncing" else if (sync == SyncState.SYNCED) "Synced" else "Sync", 13.5f)
    }
  }
}

/** The phone's app sends a newer plan than this app reads, so there's nothing here it can show. */
@Composable
fun Outdated() = ScreenScaffold {
  Page {
    Mark(64f)
    Say("Update\nthe watch app", 104f)
  }
}

@Composable
private fun BoxScope.Mark(top: Float) =
  Box(Modifier.align(Alignment.TopCenter).offset(y = top.dp)) { Sign(R.drawable.ic_mark, 40.dp, color = Color.White) }

@Composable
private fun BoxScope.Say(words: String, top: Float) = Text(
  words,
  style = type(14.5f, 20f, FontWeight.SemiBold, spacing = -0.015f),
  textAlign = TextAlign.Center,
  modifier = Modifier.align(Alignment.TopCenter).offset(y = top.dp),
)

/** A workout that's done: what it came to, and then each set. */
@Composable
private fun Past(entry: HistoryEntry, body: String?, unit: String) {
  val view = LocalView.current
  val list = rememberScalingLazyListState(initialCenterItemIndex = 0)

  ScreenScaffold(scrollState = list, timeText = { TimeOfDay(color = Color.White) }) {
    Rows(list, page = true) {
      page {
        Body(body, light = 0.62f)
        Column(Modifier.align(Alignment.TopCenter).offset(y = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
          Line(plainly(entry.name), 15f, room = 150.dp, line = 21f, least = 0.8f)
          Text(dayLabel(entry.startedAt, System.currentTimeMillis()), style = type(12.5f, 17f), color = Dim)
          if (entry.volumeKg > 0) Text(volume(entry.volumeKg, unit), style = type(30f, 36f, FontWeight.SemiBold, spacing = -0.035f), modifier = Modifier.padding(top = 7.dp))
          Row(Modifier.padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("${formatMinutes(entry.endedAt - entry.startedAt)} · ${setsLabel(entry.setCount)}", style = type(12.5f, 17f), color = Dim)
            if (entry.recordCount > 0) {
              Text(
                if (entry.recordCount == 1) "1 PR" else "${entry.recordCount} PRs",
                style = type(11.5f, 17f, FontWeight.SemiBold),
                modifier = Modifier.background(LocalAccent.current.fill, RoundedCornerShape(6.dp)).padding(horizontal = 6.dp),
              )
            }
          }
        }
        if (entry.exercises.isNotEmpty()) {
          Pill(
            onClick = {
              view.performHapticFeedback(LIGHT_TAP)
              Store.copy(entry)
            },
            width = 124.dp,
            height = 32.dp,
            modifier = Modifier.align(Alignment.TopCenter).offset(y = 154.dp),
            color = Main,
            top = 6.dp,
            bottom = 18.dp,
          ) {
            PillWord("Copy Workout", 14f)
          }
        }
      }
      items(entry.exercises) { Sets(it, it.unitIn(unit)) }
    }
  }
}

/** `9,240 kg`, with the unit small beside it. */
private fun volume(kg: Double, unit: String) = buildAnnotatedString {
  append(formatVolume(kg, unit).removeSuffix(" $unit"))
  withStyle(SpanStyle(color = Dim, fontSize = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em)) { append(" $unit") }
}

/** An exercise's sets, each by its number among the working sets or by what kind it was. */
@Composable
private fun Sets(exercise: ExerciseRow, unit: String) {
  Column(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Text(exerciseName(exercise.name, 14.5f), style = type(14.5f, 20f, FontWeight.SemiBold), textAlign = TextAlign.Center)
    Column(Modifier.width(IntrinsicSize.Max)) {
      exercise.sets.forEachIndexed { index, set ->
        Row {
          Text(exercise.setMark(index), style = type(14f, 19f), color = Dim, modifier = Modifier.width(22.dp))
          Text(formatValues(set.weightKg, set.reps, set.seconds, unit), style = type(14f, 19f), maxLines = 1)
        }
      }
    }
  }
}

/** The part of the body a workout's for, lit in the accent and fading into the page. One the phone doesn't say has no picture. */
@Composable
private fun Body(part: String?, light: Float = 1f) {
  val (body, lines) = pictureOf(part) ?: return
  val picture = ImageBitmap.imageResource(body)
  val lit = ImageBitmap.imageResource(lines)
  val accent = LocalAccent.current.lines
  Canvas(Modifier.size(PAGE, PAGE * (picture.height.toFloat() / picture.width))) {
    val whole = IntSize(size.width.toInt() + 1, size.height.toInt() + 1)
    drawImage(picture, dstSize = whole, alpha = light)
    // The lit muscles' lines are light of their own, on top of the body's.
    drawImage(lit, dstSize = whole, alpha = light, colorFilter = ColorFilter.tint(accent, BlendMode.Modulate), blendMode = BlendMode.Plus)
  }
}

/** The body, and the lines of its lit muscles: `Near` in `src/lib/tabs/near.ts`, drawn by `scripts/one/watch-bodies.py`. */
private fun pictureOf(part: String?): Pair<Int, Int>? = when (part) {
  "chest" -> R.drawable.body_chest to R.drawable.lines_chest
  "back" -> R.drawable.body_back to R.drawable.lines_back
  "arm" -> R.drawable.body_arm to R.drawable.lines_arm
  "core" -> R.drawable.body_core to R.drawable.lines_core
  "legs" -> R.drawable.body_legs to R.drawable.lines_legs
  "legsback" -> R.drawable.body_legsback to R.drawable.lines_legsback
  "calves" -> R.drawable.body_calves to R.drawable.lines_calves
  "whole" -> R.drawable.body_whole to R.drawable.lines_whole
  "wholeback" -> R.drawable.body_wholeback to R.drawable.lines_wholeback
  else -> null
}

/** Rows get a little smaller and darker near the round edge. */
private val Edge = ScalingLazyColumnDefaults.scalingParams(edgeScale = 0.86f, edgeAlpha = 0.4f)

/**
 * A list of plain rows, which starts with its second in the middle of the screen, or with a whole page
 * when that's its first. A page needs no room above it, and the offset says so: the list stays blank
 * until there's less than none to wait for.
 */
@Composable
fun Rows(list: ScalingLazyListState, page: Boolean = false, content: ScalingLazyListScope.() -> Unit) = Measured {
  // Scrolled, they go into the dark before they reach the clock, which comes back once the list is still.
  val scrolled by animateFloatAsState(if (list.canScrollBackward) 1f else 0f)
  ScalingLazyColumn(
    state = list,
    contentPadding = PaddingValues(0.dp),
    verticalArrangement = Arrangement.spacedBy(0.dp),
    scalingParams = Edge,
    autoCentering = if (page) AutoCenteringParams(itemIndex = 0, itemOffset = 1) else AutoCenteringParams(),
    modifier = Modifier.fillMaxSize().drawWithContent {
      drawContent()
      val tall = 46.dp.toPx()
      drawRect(Brush.verticalGradient(0.5f to Color.Black, 1f to Color.Transparent, endY = tall), size = Size(size.width, tall), alpha = scrolled)
    },
    content = content,
  )
}

/** A whole page as an item of a list. */
private fun ScalingLazyListScope.page(content: @Composable BoxScope.() -> Unit) = item {
  Box(Modifier.fillParentMaxSize()) { Page(content = content) }
}

@Composable
private fun Head(words: String) =
  Text(words, style = type(12.5f, 18f, FontWeight.SemiBold), color = Dim, modifier = Modifier.padding(top = 10.dp, bottom = 2.dp))

@Composable
private fun ListRow(name: String, vararg about: String, onClick: () -> Unit) {
  Column(
    Modifier
      .fillMaxWidth()
      .padding(horizontal = SIDE)
      .clip(RoundedCornerShape(16.dp))
      .clickable(role = Role.Button, onClick = onClick)
      .heightIn(min = Touch)
      .padding(vertical = 6.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    Text(name, style = type(16f, 20f, FontWeight.SemiBold, spacing = -0.015f), textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
    about.filter(String::isNotEmpty).forEach {
      Text(it, style = type(12.5f, 16f), color = Dim, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
  }
}

@Composable
private fun Sync() {
  val sync by Store.sync.collectAsState()
  val color = if (sync == SyncState.IDLE || sync == SyncState.SYNCING) LocalAccent.current.text else Dim
  Row(
    Modifier
      .clip(RoundedCornerShape(16.dp))
      .clickable(role = Role.Button, onClick = Store::requestSync)
      .heightIn(min = Touch)
      .padding(horizontal = 24.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Sign(if (sync == SyncState.SYNCED) R.drawable.ic_check else R.drawable.ic_sync, 13.dp, color = color)
    Text(
      when (sync) {
        SyncState.IDLE -> "Sync"
        SyncState.SYNCING -> "Syncing"
        SyncState.SYNCED -> "Synced"
        SyncState.NO_PHONE -> "Phone not connected"
        SyncState.APP_CLOSED -> "Open Wellstead on your phone"
      },
      style = type(14f, 17f, FontWeight.SemiBold),
      color = color,
      maxLines = 2,
    )
  }
}
