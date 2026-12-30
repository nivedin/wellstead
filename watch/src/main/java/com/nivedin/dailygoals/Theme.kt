package com.nivedin.dailygoals

import android.view.HapticFeedbackConstants
import androidx.annotation.DrawableRes
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.absolutePadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.offset
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.LocalContentColor
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeText
import androidx.wear.compose.material3.TimeTextDefaults
import androidx.wear.compose.material3.timeTextCurvedText
import kotlin.math.min
import kotlin.math.roundToInt

// What every page is made with: a black stage, white words, one white button, and the plan's accent on
// what's alive.

/** The plan's accent. `text` is for words and rings, and `fill`, which is deeper, goes behind white words. */
@Immutable
class Accent(val text: Color, val fill: Color) {
  /** The lines of a lit muscle, which are added to the body's picture and so want more light. */
  val lines = Color(min(fill.red * 1.4f, 1f), min(fill.green * 1.4f, 1f), min(fill.blue * 1.4f, 1f))
}

val LocalAccent = compositionLocalOf { Accent(Color(0xFFE0607E), Color(0xFF8C1D40)) }

/**
 * Whether the screen is fully on. On the always-on display it's dimmed and redrawn about once a
 * minute, so nothing may animate or count seconds there.
 */
val LocalLit = compositionLocalOf { true }

/** Words that only say more. */
val Dim = Color.White.copy(alpha = 0.6f)

/** A sign that only says there's more behind. */
val Faint = Color.White.copy(alpha = 0.42f)

/** On the always-on display: what's read first, and the rest. */
val Asleep = Color.White.copy(alpha = 0.58f)
val AsleepDim = Color.White.copy(alpha = 0.47f)

/** The page's one main button, and what's on it. */
val Main = Color(0xFFF2F1F3)
val OnMain = Color(0xFF0B0B0C)

/** The other buttons, the main one when all it does is take something back, and the one that can't be taken back. */
val Quiet = Color(0xFF1B1B1E)
val Back = Color(0xFF2B2B2F)
val Danger = Color(0xFFC4122B)

// The phone's haptics, in what a watch has: SPEC.md, "Motion and haptics".
const val LIGHT_TAP = HapticFeedbackConstants.KEYBOARD_TAP
const val LIGHT_TICK = HapticFeedbackConstants.CLOCK_TICK
const val SUCCESS = HapticFeedbackConstants.CONFIRM
const val WARNING = HapticFeedbackConstants.REJECT

/** The least a finger can be asked to hit. Controls drawn smaller take touches out to this. */
val Touch = 48.dp

/** What every page is laid out on: the screen of a 40mm watch. On another it's drawn larger or smaller whole. */
val PAGE = 204.dp

/** How far in from the edge a list's rows are. */
val SIDE = 20.dp

/** A page laid out to the point. The system's font size leaves it alone: there's no room for its words to grow into. */
@Composable
fun Page(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
  BoxWithConstraints(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    val scale = min(maxWidth, maxHeight) / PAGE
    CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density * scale, 1f)) {
      Box(Modifier.size(PAGE), content = content)
    }
  }
}

/** What's inside keeps `PAGE`'s measures on every watch, as a page does, and follows the system's font size. */
@Composable
fun Measured(content: @Composable () -> Unit) {
  val system = LocalDensity.current
  val scale = LocalConfiguration.current.screenWidthDp / PAGE.value
  CompositionLocalProvider(LocalDensity provides Density(system.density * scale, system.fontScale), content = content)
}

/** The time, along the top of the screen. `top` is how far in from the edge it is. */
@Composable
fun TimeOfDay(top: Float = 7f, color: Color = if (LocalLit.current) Color.White.copy(alpha = 0.72f) else Asleep) {
  val scale = LocalConfiguration.current.screenWidthDp / PAGE.value
  val style = TimeTextDefaults.timeTextStyle(color = color, fontSize = (12.5f * scale).sp)
  TimeText(backgroundColor = Color.Transparent, contentPadding = PaddingValues((top * scale).dp)) {
    timeTextCurvedText(it, style)
  }
}

/**
 * Type `size` large on a line `line` high, with nothing more above or below it. `halo` darkens what's
 * behind it, where that's the heart's line.
 */
fun type(
  size: Float,
  line: Float = size + 4,
  weight: FontWeight = FontWeight.Medium,
  spacing: Float = -0.01f,
  halo: Boolean = false,
) = TextStyle(
  fontSize = size.sp,
  lineHeight = line.sp,
  fontWeight = weight,
  letterSpacing = spacing.em,
  // Digits of one width, so nothing shifts as a number changes.
  fontFeatureSettings = "tnum",
  platformStyle = PlatformTextStyle(includeFontPadding = false),
  lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
  shadow = if (halo) Shadow(Color.Black, blurRadius = 8f) else null,
)

/** Holds large type to the height of its line, which is less than the type makes room for: what's below comes up to it. */
fun Modifier.tight(line: Float) = height(line.dp).wrapContentHeight(unbounded = true)

/** An exercise's name, and what it's done with smaller and quieter after it. */
fun exerciseName(name: String, size: Float, color: Color = Color.White, quiet: Color = Dim, weight: FontWeight = FontWeight.SemiBold) =
  buildAnnotatedString {
    val (exercise, equipment) = splitName(name)
    withStyle(SpanStyle(color = color, fontSize = size.sp, fontWeight = weight, letterSpacing = (-0.02).em)) { append(exercise) }
    if (equipment != null) {
      withStyle(SpanStyle(color = quiet, fontSize = (size * 0.86f).sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.01).em)) {
        append(" $equipment")
      }
    }
  }

/**
 * One line of words with this much room. Too long for it, they're set down to `least` of their size;
 * longer still, they stand cut, fading at their end, once they've slid past to be read whole.
 */
@Composable
fun Line(
  words: (size: Float) -> AnnotatedString,
  size: Float,
  room: Dp,
  modifier: Modifier = Modifier,
  line: Float = size + 4,
  least: Float = 0.93f,
  color: Color = Color.White,
  weight: FontWeight = FontWeight.SemiBold,
  spacing: Float = -0.02f,
) {
  val measurer = rememberTextMeasurer()
  val space = with(LocalDensity.current) { room.toPx() }
  val whole = words(size)
  val wide = remember(whole, space) {
    measurer.measure(whole, type(size, line, weight, spacing), maxLines = 1, softWrap = false).size.width
  }
  val fit = space / wide
  val slides = LocalLit.current
  key(whole) {
    val shown = size * fit.coerceIn(least, 1f)
    Text(
      words(shown),
      style = type(shown, line, weight, spacing),
      color = color,
      maxLines = 1,
      softWrap = false,
      modifier = modifier.widthIn(max = room)
        .then(if (fit < least) Modifier.fadesOut() else Modifier)
        .then(if (fit < least && slides) Modifier.basicMarquee(iterations = 1, initialDelayMillis = NAME_PAUSE) else Modifier),
    )
  }
}

/** A name as it's written. */
fun plainly(name: String) = { _: Float -> AnnotatedString(name) }

/** How long a sliding name rests at its start, to be read from the beginning. */
private const val NAME_PAUSE = 1500

private fun Modifier.fadesOut() = drawWithContent {
  drawContent()
  drawRect(Brush.horizontalGradient(0.84f to Color.Transparent, 1f to Color.Black, endX = size.width))
}

/** Draws a row wider than this smaller, whole, so that it fits. */
fun Modifier.shrinksTo(room: Dp) = layout { measurable, constraints ->
  val whole = measurable.measure(Constraints(maxHeight = constraints.maxHeight))
  val scale = min(1f, room.toPx() / whole.width)
  val width = (whole.width * scale).roundToInt()
  layout(width, whole.height) {
    whole.placeWithLayer((width - whole.width) / 2, 0) {
      scaleX = scale
      scaleY = scale
    }
  }
}

/**
 * Takes touches this far beyond what's drawn, without taking the room: the screen has none to
 * spare, and a finger needs more than it shows. What follows is the part that's drawn.
 */
@Composable
fun Modifier.tap(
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
    .clickable(touches, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
    .absolutePadding(left, top, right, bottom)
    .clip(shape)
    .indication(touches, LocalIndication.current)
}

/** A button, with a sign or a word in it. */
@Composable
fun Pill(
  onClick: () -> Unit,
  width: Dp,
  height: Dp,
  modifier: Modifier = Modifier,
  color: Color = Quiet,
  ink: Color = if (color == Main) OnMain else Color.White,
  enabled: Boolean = true,
  left: Dp = 0.dp,
  top: Dp = 0.dp,
  right: Dp = 0.dp,
  bottom: Dp = 0.dp,
  content: @Composable () -> Unit,
) {
  CompositionLocalProvider(LocalContentColor provides ink) {
    Box(
      modifier = modifier
        .alpha(if (enabled) 1f else 0.35f)
        .tap(left, top, right, bottom, enabled = enabled, onClick = onClick)
        .size(width, height)
        .background(color),
      contentAlignment = Alignment.Center,
    ) {
      content()
    }
  }
}

/** A word on a button. */
@Composable
fun PillWord(word: String, size: Float) = Text(word, style = type(size, weight = FontWeight.SemiBold), maxLines = 1)

@Composable
fun Sign(@DrawableRes icon: Int, size: Dp, description: String? = null, color: Color = LocalContentColor.current) =
  Icon(painterResource(icon), description, Modifier.size(size), tint = color)

/** Which of the workout's two pages this is. They take no touches. */
@Composable
fun BoxScope.PageDots(current: Int) {
  Row(Modifier.align(Alignment.TopCenter).offset(y = 189.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    repeat(2) {
      Box(Modifier.size(4.5.dp).background(Color.White.copy(alpha = if (it == current) 1f else 0.32f), CircleShape))
    }
  }
}
