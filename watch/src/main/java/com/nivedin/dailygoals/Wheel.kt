package com.nivedin.dailygoals

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.pointer.util.addPointerInputChange
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextMotion
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Slows into a number as a wheel does. */
private val Settling = CubicBezierEasing(0.25f, 1f, 0.5f, 1f)

/** How long one notch of the bezel takes to turn it, and a change that isn't a hand's. */
private const val NOTCH = 190
private const val CHANGE = 320

/** A crown that turns smoothly has stopped once it's been quiet this long. */
private const val STILL = 110L

/** How long a flick would run on at the speed it was let go. */
private const val RUNS_ON = 0.26f

/** The furthest a change is rolled through whole. From further off it comes in from one number away. */
private const val FAR = 12

/** How far it gives at its end, where there's no number to turn to. */
private const val GIVE = 0.3f

/**
 * A dial being turned. A finger, the bezel or a change from elsewhere turns it, and under a hand each
 * number that comes to the front is what the set holds.
 */
@Stable
class Reel(start: Dial, private val scope: CoroutineScope) {
  var dial by mutableStateOf(start)
    private set

  /** How far it's turned, in places, from the number in front. */
  var turn by mutableFloatStateOf(0f)
    private set

  /** Turns the set's own number by one, and gives the dial for what the set then holds. */
  var step: (up: Boolean) -> Dial = { dial }

  /** Where a hand has it, while one does. It's drawn leaning to the nearer number from there. */
  private var held: Float? = null

  /** How many places it's still to roll. */
  private var ahead = 0
  private var rolling: Job? = null
  private var stilled: Job? = null

  /**
   * Turned by the bezel, or by a crown. A bezel sends a whole place for each notch, and rolls that far;
   * a smooth crown sends a little at a time, and is followed.
   */
  fun turned(places: Float) {
    if (abs(places) >= 1 && held == null) return notch(places > 0)
    drag(places.coerceIn(-1f, 1f))
    stilled = scope.launch {
      delay(STILL)
      letGo()
    }
  }

  /** On to the next number, or to one past the number it's already rolling to. */
  fun notch(up: Boolean) = roll(ahead + if (up) 1 else -1, NOTCH)

  /** Moved by hand, this many places on. */
  fun drag(places: Float) {
    val from = held ?: turn
    stop()
    val to = (from + places).coerceAtLeast(dial.first - GIVE)
    val at = to - turnTo(to)
    held = at
    turn = lean(at.toDouble()).toFloat()
  }

  /** A finger on it stops it. */
  fun hold() {
    if (rolling?.isActive != true) return
    stop()
    held = turn
  }

  /** Let go at this many places a second: it runs on, and stops at a number. */
  fun letGo(speed: Float = 0f) {
    val from = held ?: return
    val to = (from + speed * RUNS_ON).roundToInt()
    roll(to, min(900f, 170 + 60 * abs(to - from)).toInt())
  }

  /** Gets to the number it's on its way to, at once. */
  fun finish() {
    val to = held?.roundToInt() ?: ahead
    stop()
    turnTo(to.coerceAtLeast(dial.first).toFloat())
    turn = 0f
  }

  /** The set holds something else, and not by this dial's doing: it rolls there. */
  fun follow(next: Dial) {
    if (next != dial) rollTo(next)
  }

  /** To another set's number. */
  fun rollTo(next: Dial) {
    stop()
    val places = dial.placesTo(next)
    val whole = places.roundToInt()
    turn -= if (abs(places - whole) < 0.01 && abs(whole) <= FAR) whole.toFloat() else sign(places).toFloat()
    dial = next
    if (turn == 0f) return
    rolling = scope.launch { animate(turn, 0f, animationSpec = tween(CHANGE, easing = Settling)) { at, _ -> turn = at } }
  }

  private fun roll(places: Int, ms: Int) {
    stop()
    val to = places.coerceAtLeast(dial.first)
    if (to == 0 && turn == 0f) return
    ahead = to
    rolling = scope.launch {
      var passed = 0
      animate(turn, to.toFloat(), animationSpec = tween(ms, easing = Settling)) { at, _ ->
        passed += turnTo(at - passed)
        ahead = to - passed
      }
    }
  }

  private fun stop() {
    rolling?.cancel()
    stilled?.cancel()
    held = null
    ahead = 0
  }

  /**
   * Turns it to so many places from the number in front. Halfway to the next, that one is in front and
   * the set holds it. Gives how many went past.
   */
  private fun turnTo(to: Float): Int {
    var passed = 0
    while (abs(to - passed) > 0.5f) {
      val on = if (to > passed) 1 else -1
      if (dial.at(on) == null) break
      dial = step(on > 0)
      passed += on
    }
    turn = to - passed
    return passed
  }
}

/** The wheel on a watch `PAGE` wide, and the band across its front: how far down the page, and how high. */
private val WHEEL = Wheel(radius = 38.0, degrees = 38.0, big = 28.0, near = 18.5)
private const val CENTRE = 95f
private const val BAND = 31f
private const val BAND_FROM = 14f
private const val UNIT = 11.5f

/** The space round the dials that turns them, from the line above to the heart rate below. */
private const val GRIP_TOP = 61f
private const val GRIP_HEIGHT = 70f

/** Where the × is, between a weight and its reps, and where a hand's side of the page ends. */
private const val TIMES = 118.5f

/** Where a dial's numbers stand: they end at `x`, before what they're counted in, or `begin` there. */
private class Stand(val x: Float, val begin: Boolean = false, val unit: String? = null)

private fun standOf(field: Field, fields: Int, timed: Boolean, unit: String) = when {
  field == Field.Weight -> Stand(92f, unit = unit)
  field == Field.Seconds -> Stand(if (timed) 86.5f else 103f, unit = "sec")
  fields == 1 -> Stand(103f, unit = "reps")
  else -> Stand(128f, begin = true)
}

private val Digits = type(28f, weight = FontWeight.Medium, spacing = -0.025f).copy(textMotion = TextMotion.Animated)
private val StillDigits = Digits.copy(fontWeight = FontWeight.Normal)
private val Units = type(UNIT)
private val Times = type(14.5f, weight = FontWeight.Normal)

/** What a number is counted in, and the ×. */
private val Beside = Color(0x99EBEBF5)

/** Room beside the seconds for the stopwatch's button, which begins here. */
const val PLAY_LEFT = 156f
const val PLAY_SIZE = 34f
const val PLAY_TOP = CENTRE - PLAY_SIZE / 2

/**
 * A set's numbers, each on its wheel, with one band across the front of them. The white one is the
 * bezel's; a finger turns any. `timed` leaves room for the stopwatch's button.
 */
@Composable
fun Dials(reels: Map<Field, Reel>, chosen: Field, timed: Boolean, unit: String, onChoose: (Field) -> Unit) {
  val measurer = rememberTextMeasurer(cacheSize = 40)
  val lit = reels.mapValues { (field, _) -> animateFloatAsState(if (field == chosen) 1f else 0f, tween(180)) }
  // Drawn, and drawn again only as it turns.
  Canvas(Modifier.size(PAGE)) {
    val to = if (timed) PLAY_LEFT - 7 else PAGE.value - BAND_FROM
    drawRoundRect(
      Color.White.copy(alpha = 0.1f),
      Offset(BAND_FROM, CENTRE - BAND / 2) * density,
      Size(to - BAND_FROM, BAND) * density,
      CornerRadius(BAND / 2 * density),
    )
    reels.forEach { (field, reel) ->
      val stand = standOf(field, reels.size, timed, unit)
      numbers(measurer, reel, stand, lit.getValue(field).value)
      stand.unit?.let { unit(measurer, it, stand, Beside) }
    }
    if (reels.size > 1) times(measurer, Beside)
  }
  reels.keys.forEach { field ->
    val from = if (field == Field.Reps && reels.size > 1) TIMES else 0f
    val to = if (field == Field.Weight) TIMES else if (timed) PLAY_LEFT - 7 else PAGE.value
    Box(
      Modifier
        .offset(from.dp, GRIP_TOP.dp)
        .size((to - from).dp, GRIP_HEIGHT.dp)
        .turns(field, reels.getValue(field), field == chosen, unit) { onChoose(field) },
    )
  }
}

/** The same numbers alone, in the same places, for the always-on display. */
@Composable
fun StillNumbers(numbers: Map<Field, Dial>, unit: String) {
  val measurer = rememberTextMeasurer()
  Canvas(Modifier.size(PAGE)) {
    numbers.forEach { (field, dial) ->
      val stand = standOf(field, numbers.size, timed = false, unit)
      val word = dial.at(0)!!
      number(measurer.measure(word, StillDigits), stand, WHEEL.place(0.0, word.length)!!, Asleep)
      stand.unit?.let { unit(measurer, it, stand, AsleepDim) }
    }
    if (numbers.size > 1) times(measurer, AsleepDim)
  }
}

/** A wheel's numbers, drawn once under the band, where they light up, and once outside it. */
private fun DrawScope.numbers(measurer: TextMeasurer, reel: Reel, stand: Stand, lit: Float) {
  val top = (CENTRE - BAND / 2) * density
  val bottom = (CENTRE + BAND / 2) * density
  val turn = reel.turn
  val seen = ceil(turn - 2).toInt()..floor(turn + 2).toInt()
  fun each(inBand: Boolean) = seen.forEach { places ->
    val word = reel.dial.at(places) ?: return@forEach
    val place = WHEEL.place((places - turn).toDouble(), word.length) ?: return@forEach
    val tall = place.size * HALF_DIGIT * place.tall
    if (if (inBand) abs(place.down) - tall > BAND / 2 else abs(place.down) + tall < BAND / 2) return@forEach
    val light = if (inBand) 0.62f + 0.38f * lit else place.light.toFloat() * (0.85f + 0.15f * lit)
    number(measurer.measure(word, Digits), stand, place, Color.White.copy(alpha = light))
  }
  clipRect(top = top, bottom = bottom) { each(inBand = true) }
  clipRect(top = top, bottom = bottom, clipOp = ClipOp.Difference) { each(inBand = false) }
}

private fun DrawScope.number(text: TextLayoutResult, stand: Stand, place: Placed, color: Color) {
  val size = place.size / WHEEL.big
  val at = Offset(stand.x, CENTRE + place.down.toFloat()) * density
  // Its own middle is what's put there, and what it turns about.
  val middle = text.firstBaseline - (WHEEL.big * HALF_DIGIT).toFloat() * density
  withTransform({
    translate(at.x, at.y)
    scale((size * place.wide).toFloat(), (size * place.tall).toFloat(), Offset.Zero)
  }) {
    drawText(text, color, Offset(if (stand.begin) 0f else -text.size.width.toFloat(), -middle))
  }
}

/** On the same line as the number in front. */
private fun DrawScope.unit(measurer: TextMeasurer, word: String, stand: Stand, color: Color) {
  val text = measurer.measure(word, Units)
  val baseline = (CENTRE + WHEEL.big * HALF_DIGIT).toFloat() * density
  drawText(text, color, Offset((stand.x + UNIT * 0.3f) * density, baseline - text.firstBaseline))
}

private fun DrawScope.times(measurer: TextMeasurer, color: Color) {
  val text = measurer.measure("×", Times)
  drawText(text, color, Offset(TIMES * density - text.size.width / 2f, (CENTRE + 5.6f) * density - text.firstBaseline))
}

/** A finger turns a dial as far as it moves, and a flick runs on. A tap gives it to the bezel. */
@Composable
private fun Modifier.turns(field: Field, reel: Reel, chosen: Boolean, unit: String, onChoose: () -> Unit): Modifier {
  val choose by rememberUpdatedState(onChoose)
  return this
    .pointerInput(reel) {
      val place = WHEEL.travel.dp.toPx()
      awaitEachGesture {
        val down = awaitFirstDown()
        reel.hold()
        val start = awaitVerticalTouchSlopOrCancellation(down.id) { change, over ->
          change.consume()
          choose()
          reel.drag(-over / place)
        }
        if (start == null) {
          if (currentEvent.changes.none { it.pressed || it.isConsumed }) choose()
          return@awaitEachGesture reel.letGo()
        }
        val moves = VelocityTracker()
        verticalDrag(start.id) { change ->
          moves.addPointerInputChange(change)
          reel.drag(-change.positionChange().y / place)
          change.consume()
        }
        reel.letGo(-moves.calculateVelocity().y / place)
      }
    }
    .semantics {
      role = Role.ValuePicker
      contentDescription = field.name
      stateDescription = listOfNotNull(reel.dial.at(0), unit.takeIf { field == Field.Weight }).joinToString(" ")
      selected = chosen
      // One place each way: it has no end to say how far along it is.
      progressBarRangeInfo = ProgressBarRangeInfo(0f, -1f..1f, steps = 1)
      setProgress { reel.notch(it > 0); true }
      onClick { choose(); true }
    }
}
