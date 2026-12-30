package com.nivedin.dailygoals

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositeShader
import androidx.compose.ui.graphics.LinearGradientShader
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Text
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

// Heart rate's own red, kept apart from every accent so it never reads as one. The phone's dark `heart`,
// `heartHot` and `heartDeep` are the same.
private val HeartRed = Color(0xFFFF453A)
private val HeartHot = Color(0xFFFF6B6B)
private val HeartDeep = Color(0xFFE3172E)

/** The bottom of the light under the line. */
private const val GROUND = 184f
private const val WIDE = 204f
private const val MIDDLE = WIDE / 2

/**
 * Where the heart is on a page: its line behind, lighting the ground under it, and the rate in front of
 * it from `rate` down, `size` large. The line gives way round the rate, `clear` to each side.
 */
private class HeartLook(val place: HeartPlace, val light: Float, val rate: Float, val size: Float, val clear: Float)

private val OnSet = HeartLook(HeartPlace(top = 126.0, low = 149.0, right = 190.0), light = 0.25f, rate = 131.5f, size = 13.5f, clear = 32f)
private val OnRest = HeartLook(HeartPlace(top = 122.0, low = 149.0, right = 174.0), light = 0.3f, rate = 119f, size = 15f, clear = 46f)
private val WristDown = HeartPlace(top = 126.0, low = 160.0, right = 182.0)

/** The rest's ring is outside this, and its page's heart inside. */
private const val INSIDE_RING = 94f

/**
 * The last two minutes of the heart behind the page, two minutes ago out of sight in the dark at the
 * left and now a dot at the right, and the rate in front. It fades in as readings come, and out once
 * the newest is no longer live. On a rest it says its highest and lowest too.
 */
@Composable
fun BoxScope.HeartBand(resting: Boolean) {
  val heart = rememberLiveHeart()
  var last by remember { mutableStateOf(heart) }
  SideEffect { if (heart != null) last = heart }
  val alpha by animateFloatAsState(if (heart != null) 1f else 0f, tween(180), finishedListener = { if (it == 0f) last = null })
  val shown = heart ?: last ?: return
  val look = if (resting) OnRest else OnSet

  Box(Modifier.matchParentSize().graphicsLayer { this.alpha = alpha }) {
    HeartLine(shown.window, look, resting)
    Rate(shown.bpm, look.size, resting, Modifier.align(Alignment.TopCenter).offset(y = look.rate.dp))
  }
}

@Composable
private fun Rate(bpm: Int, size: Float, resting: Boolean, modifier: Modifier) {
  Row(
    modifier.clearAndSetSemantics { contentDescription = "Heart rate, $bpm beats per minute" },
    horizontalArrangement = Arrangement.spacedBy((size * 0.26f).dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Canvas(Modifier.size((size * 0.8f).dp)) {
      drawCircle(Brush.radialGradient(listOf(HeartRed.copy(alpha = 0.34f), HeartRed.copy(alpha = 0f)), radius = this.size.width * 0.94f), this.size.width * 0.94f)
      scale(this.size.width / HEART_SIZE, Offset.Zero) {
        drawPath(HeartShape, Brush.verticalGradient(0f to HeartHot, 0.55f to HeartRed, 1f to HeartDeep, endY = HEART_SIZE))
      }
    }
    Text(bpm.toString(), style = type(size, size + 3, FontWeight.SemiBold, halo = true), modifier = Modifier.alignByBaseline())
    if (resting) Text("BPM", style = type(size * 0.74f, size, halo = true), color = Dim, modifier = Modifier.alignByBaseline())
  }
}

private const val HEART_SIZE = 16f
private val HeartShape = PathParser().parsePathString(
  "M8,14.5C7.5,14.5 1,10.6 1,5.9 1,3.35 2.8,1.6 4.95,1.6 6.25,1.6 7.35,2.25 8,3.3 8.65,2.25 9.75,1.6 11.05,1.6 13.2,1.6 15,3.35 15,5.9 15,10.6 8.5,14.5 8,14.5Z",
).toPath()

@Composable
private fun HeartLine(beats: List<Beat>, look: HeartLook, resting: Boolean) {
  val measurer = rememberTextMeasurer()
  Spacer(
    Modifier.fillMaxSize().drawWithCache {
      val stretches = stretches(look.place.lines(beats, until = beats.last().at))
      val grounds = stretches.map { it.ground(look) }
      val strokes = stretches.map { it.along(Across, 0.8f) }
      val now = stretches.last().line.last()
      val inside = Path().apply { addOval(Rect(Offset(MIDDLE, MIDDLE), INSIDE_RING)) }
      fun DrawScope.band() {
        stretches.forEachIndexed { i, stretch ->
          stretch.under?.let { drawPath(it, grounds[i]) }
          with(stretch) { drawn(strokes[i], 1.6f) }
        }
        clear(Offset(MIDDLE, look.rate + look.size * 0.62f), look.clear, look.size)
        drawCircle(HeartRed.copy(alpha = 0.2f), 5.5f, now.offset())
        drawCircle(HeartHot, 2.3f, now.offset())
      }
      onDrawBehind {
        scale(density, Offset.Zero) { if (resting) clipPath(inside) { band() } else band() }
        if (resting) ends(measurer, beats, look)
      }
    },
  )
}

/** The line alone, dim, with the heart's outline on it: a rate said here could be a minute old. */
@Composable
fun StillHeart(beats: List<Beat>) {
  Spacer(
    Modifier.fillMaxSize().drawWithCache {
      val stretches = stretches(WristDown.lines(beats, until = beats.last().at))
      val strokes = stretches.map { it.along(Across, 0.64f) }
      val under = stretches.firstOrNull { MIDDLE <= it.to } ?: stretches.last()
      val middle = Offset(MIDDLE, heightAt(MIDDLE.toDouble(), under.line).toFloat())
      val size = OnSet.size * 0.8f
      onDrawBehind {
        scale(density, Offset.Zero) {
          stretches.forEachIndexed { i, stretch -> with(stretch) { drawn(strokes[i], 1.4f) } }
          clear(middle, OnSet.size * 0.95f, OnSet.size * 0.95f)
          translate(middle.x - size / 2, middle.y - size / 2) {
            scale(size / HEART_SIZE, Offset.Zero) { drawPath(HeartShape, HeartRed.copy(alpha = 0.7f), style = Stroke(1.4f)) }
          }
        }
      }
    },
  )
}

/** How much of its light the line has across the page, which is dark where it's two minutes old. */
private val Across = listOf(0.02f to 0f, 0.24f to 0.46f, 0.6f to 0.86f, 0.8f to 1f, 1f to 1f)

/** What's there at `x` of points joined by straight lines. */
private fun List<Pair<Float, Float>>.at(x: Float): Float {
  val next = indexOfFirst { it.first >= x }
  if (next <= 0) return if (next == 0) first().second else last().second
  val (from, a) = this[next - 1]
  val (to, b) = this[next]
  return a + (b - a) * (x - from) / (to - from)
}

private fun Point.offset() = Offset(x.toFloat(), y.toFloat())

private fun stretches(lines: List<List<Point>>) = lines.map { Stretch(it, newest = it === lines.last()) }

/** An unbroken stretch of the line. It comes out of the dark where it starts, and goes back into it where the readings stop. */
private class Stretch(val line: List<Point>, val newest: Boolean) {
  val from = line.first().x.toFloat()
  val to = line.last().x.toFloat()
  private val path = if (line.size > 1) smooth(line) else null

  /** The ground under it. */
  val under = path?.let {
    Path().apply {
      addPath(it)
      lineTo(to, GROUND)
      lineTo(from, GROUND)
      close()
    }
  }

  /** Its colour along it, with this much `light` where `across` has it all. */
  fun along(across: List<Pair<Float, Float>>, light: Float): Shader {
    val edge = min(22f, (to - from) * 0.4f)
    val stops = List(STOPS + 1) { it / STOPS.toFloat() }
    val colors = stops.map {
      val x = from + (to - from) * it
      val start = if (edge > 0) min((x - from) / edge, 1f) else 1f
      val end = if (edge > 0 && !newest) min((to - x) / edge, 1f) else 1f
      HeartRed.copy(alpha = light * across.at(x / WIDE) * start * end)
    }
    return LinearGradientShader(Offset(from, 0f), Offset(max(to, from + 1), 0f), colors, stops)
  }

  /** Its light on the ground, which is out again under the newest reading. */
  fun ground(look: HeartLook): Brush {
    val right = look.place.right.toFloat() / WIDE
    val across = along(listOf(0.02f to 0f, 0.24f to 0.46f, 0.6f to 0.86f, 0.7f to 0.9f, right to 0f), 1f)
    val down = LinearGradientShader(
      Offset(0f, look.place.top.toFloat()),
      Offset(0f, GROUND),
      listOf(1f, 0.38f, 0f).map { HeartRed.copy(alpha = look.light * it) },
    )
    return ShaderBrush(CompositeShader(dst = down, src = across, blendMode = BlendMode.DstIn))
  }

  /** A reading with none near it is a dot: nothing is drawn that wasn't measured. */
  fun DrawScope.drawn(color: Shader, wide: Float) {
    if (path != null) drawPath(path, ShaderBrush(color), style = Stroke(wide, cap = StrokeCap.Round, join = StrokeJoin.Round))
    else drawCircle(HeartRed.copy(alpha = 0.8f * Across.at(from / WIDE)), wide, line[0].offset())
  }
}

private const val STOPS = 16

/** Where the line gives way to what stands in front of it. */
private fun DrawScope.clear(middle: Offset, wide: Float, tall: Float) = scale(1f, tall / wide, middle) {
  drawCircle(Brush.radialGradient(0.62f to Color.Black.copy(alpha = 0.9f), 1f to Color.Black.copy(alpha = 0f), center = middle, radius = wide), wide, middle)
}

/** The highest over the line where it was, and the lowest under it, both clear of the rate in the middle and inside the ring. */
private fun DrawScope.ends(measurer: TextMeasurer, beats: List<Beat>, look: HeartLook) {
  val points = look.place.lines(beats, until = beats.last().at).flatten()
  val clear = look.size * 2.5f + 15
  fun say(at: Int, down: Float) {
    val (x, y) = points[at].offset()
    val top = y + down
    val reach = sqrt(INSIDE_RING * INSIDE_RING - (top + 11 - MIDDLE) * (top + 11 - MIDDLE)) - 10
    val beside = (if (x < MIDDLE) min(x, MIDDLE - clear) else max(x, MIDDLE + clear)).coerceIn(MIDDLE - reach, min(MIDDLE + reach, look.place.right.toFloat() - 18))
    val text = measurer.measure(beats[at].bpm.toString(), type(10.5f, 11f, halo = true))
    drawText(text, Color.White.copy(alpha = 0.56f), Offset(beside * density - text.size.width / 2f, top * density))
  }
  val high = beats.maxOf { it.bpm }
  val low = beats.minOf { it.bpm }
  say(beats.indexOfFirst { it.bpm == high }, -14f)
  if (low != high) say(beats.indexOfLast { it.bpm == low }, 4f)
}

/** A smooth line through a stretch of readings. */
private fun smooth(points: List<Point>): Path {
  val slopes = slopes(points)
  return Path().apply {
    moveTo(points[0].x.toFloat(), points[0].y.toFloat())
    for (i in 1..points.lastIndex) {
      val a = points[i - 1]
      val b = points[i]
      val third = (b.x - a.x) / 3
      cubicTo(
        (a.x + third).toFloat(), (a.y + third * slopes[i - 1]).toFloat(),
        (b.x - third).toFloat(), (b.y - third * slopes[i]).toFloat(),
        b.x.toFloat(), b.y.toFloat(),
      )
    }
  }
}
