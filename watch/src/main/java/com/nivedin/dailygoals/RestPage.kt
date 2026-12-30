package com.nivedin.dailygoals

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Text

/** What's left of a rest, in the ring and in seconds, and the set that's next, which a tap opens to change. */
@Composable
fun RestPage(workout: Workout, page: Int, now: State<Long>, unit: String, measured: Boolean, onEdit: () -> Unit) {
  val view = LocalView.current
  val endsAt = workout.restEndsAt ?: 0L
  val next = workout.order().getOrNull(page)?.takeIf { !workout.setAt(it).done }
  val adjust = { seconds: Int ->
    view.performHapticFeedback(LIGHT_TICK)
    Store.edit { it?.adjustRest(seconds, System.currentTimeMillis()) }
  }

  Page {
    if (measured) HeartBand(resting = true)
    Ring(endsAt, (workout.restSeconds ?: 1) * 1000f, now)
    // The countdown between its two changes, as a round screen is widest across its middle.
    Row(
      Modifier.align(Alignment.TopCenter).offset(y = if (measured) 42.dp else 64.dp),
      horizontalArrangement = Arrangement.spacedBy(7.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Pill({ adjust(-15) }, 34.dp, 34.dp, left = 14.dp, top = 7.dp, bottom = 7.dp) { PillWord("−15", 12.5f) }
      Left(endsAt, now)
      Pill({ adjust(15) }, 34.dp, 34.dp, top = 7.dp, right = 14.dp, bottom = 7.dp) { PillWord("+15", 12.5f) }
    }
    if (next != null) {
      val set = workout.setAt(next)
      val exercise = workout.exercises[next.exercise]
      Row(
        Modifier
          .align(Alignment.TopCenter)
          .offset(y = if (measured) 83.dp else 110.dp)
          .tap(left = 12.dp, top = 4.dp, right = 12.dp, bottom = 18.dp, shape = RoundedCornerShape(6.dp), onClick = onEdit)
          .shrinksTo(168.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Line(plainly(workout.shortName(exercise)), 13f, room = 110.dp, color = Dim, weight = FontWeight.Medium, spacing = -0.01f)
        Text(formatValues(set.weightKg, set.reps, set.seconds, exercise.unitIn(unit)), style = type(13f, 17f, FontWeight.SemiBold, halo = true))
        Sign(R.drawable.ic_forward, 9.dp, color = Faint)
      }
    }
    Pill(
      onClick = {
        view.performHapticFeedback(LIGHT_TAP)
        Store.edit { it?.withRest(null, null, System.currentTimeMillis()) }
      },
      width = 58.dp,
      height = 30.dp,
      modifier = Modifier.align(Alignment.TopCenter).offset(y = 153.dp),
      left = 24.dp,
      top = 8.dp,
      right = 24.dp,
      bottom = 21.dp,
    ) {
      PillWord("Skip", 13.5f)
    }
  }
}

@Composable
private fun Left(endsAt: Long, now: State<Long>) = Text(
  formatClock(secondsLeft(endsAt, now.value)),
  style = type(37f, 41f, spacing = -0.035f),
  modifier = Modifier.shrinksTo(82.dp).tight(41f),
)

/** What's left of the rest, round the edge of the screen from the top. Drawn again each second, and nothing with it. */
@Composable
private fun Ring(endsAt: Long, total: Float, now: State<Long>) {
  val accent = LocalAccent.current.text
  Canvas(Modifier.size(PAGE)) {
    val wide = 4.5.dp.toPx()
    val inset = 3.dp.toPx() + wide / 2
    val corner = Offset(inset, inset)
    val round = Size(size.width - 2 * inset, size.height - 2 * inset)
    val left = ((endsAt - now.value) / total).coerceIn(0f, 1f)
    drawArc(Color.White.copy(alpha = 0.1f), 0f, 360f, false, corner, round, style = Stroke(wide))
    if (left > 0) drawArc(accent, -90f, 360 * left, false, corner, round, style = Stroke(wide, cap = StrokeCap.Round))
  }
}
