package com.nivedin.dailygoals

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.itemsIndexed
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text

/** The whole workout: how long it's run, each exercise and how far along it is, and the two ways out. */
@Composable
fun Overview(workout: Workout, list: ScalingLazyListState, onOpen: (Int) -> Unit) {
  val view = LocalView.current
  val left = workout.setCount - workout.doneCount
  // Asked on the button itself. Checking another set takes the question back.
  var asking by remember(workout.doneCount) { mutableStateOf<Ending?>(null) }

  ScreenScaffold(scrollState = list) {
    Rows(list) {
      item {
        Column(Modifier.padding(bottom = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
          Line(plainly(workout.name), 12.5f, room = 130.dp, color = Dim, weight = FontWeight.Medium, spacing = -0.01f)
          Elapsed(workout.startedAt, 27f)
        }
      }
      itemsIndexed(workout.exercises) { index, exercise -> ExerciseLine(exercise) { onOpen(index) } }
      item {
        Column(Modifier.padding(top = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
          if (workout.doneCount > 0) {
            Pill(
              onClick = {
                if (left == 0 || asking == Ending.Finish) {
                  view.performHapticFeedback(SUCCESS)
                  Store.finish()
                } else {
                  view.performHapticFeedback(LIGHT_TAP)
                  asking = Ending.Finish
                }
              },
              width = 116.dp,
              height = 32.dp,
              color = Main,
              top = 7.dp,
              bottom = 7.dp,
            ) {
              PillWord(if (asking == Ending.Finish) "Finish? $left left" else "Finish", 14f)
            }
            Box(Modifier.height(14.dp))
          }
          val sure = asking == Ending.Discard
          Pill(
            onClick = {
              if (sure) {
                view.performHapticFeedback(WARNING)
                Store.discard()
              } else {
                view.performHapticFeedback(LIGHT_TAP)
                asking = Ending.Discard
              }
            },
            width = 116.dp,
            height = 32.dp,
            color = if (sure) Danger else Color.Transparent,
            ink = if (sure) Color.White else Dim,
            top = 7.dp,
            bottom = 7.dp,
          ) {
            PillWord(if (sure) "Discard?" else "Discard", 14f)
          }
        }
      }
    }
    Page {
      // The list goes into the dark above the dots.
      Box(
        Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(52.dp)
          .background(Brush.verticalGradient(0f to Color.Transparent, 0.45f to Color.Black)),
      )
      PageDots(OVERVIEW_PAGE)
    }
  }
}

/** The two ways out of a workout, each asked about once before it's taken. */
private enum class Ending { Finish, Discard }

@Composable
private fun ExerciseLine(exercise: ExerciseRow, onClick: () -> Unit) {
  val done = exercise.sets.count { it.done }
  val all = exercise.sets.isNotEmpty() && done == exercise.sets.size
  val (name, equipment) = splitName(exercise.name)
  Row(
    Modifier
      .fillMaxWidth()
      .padding(horizontal = SIDE)
      .clip(RoundedCornerShape(16.dp))
      .clickable(role = Role.Button, onClick = onClick)
      .heightIn(min = 44.dp)
      .padding(start = 12.dp, top = 4.dp, bottom = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Progress(done, exercise.sets.size, all)
    Column {
      Text(
        name,
        style = type(15.5f, 19f, FontWeight.SemiBold, spacing = -0.015f),
        color = if (all) Dim else Color.White,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
      )
      Text(
        listOfNotNull(equipment, "$done/${exercise.sets.size}").joinToString(" · "),
        style = type(12.5f, 15f),
        color = Dim,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
    }
  }
}

/** How far along an exercise is, and a tick once it's all done. */
@Composable
private fun Progress(done: Int, total: Int, all: Boolean) {
  val accent = LocalAccent.current.text
  Box(contentAlignment = Alignment.Center) {
    Canvas(Modifier.size(24.dp)) {
      val wide = 2.6.dp.toPx()
      val corner = Offset(wide / 2, wide / 2)
      val round = Size(size.width - wide, size.height - wide)
      drawArc(Color.White.copy(alpha = 0.16f), 0f, 360f, false, corner, round, style = Stroke(wide))
      if (done > 0) drawArc(accent, -90f, 360f * done / total, false, corner, round, style = Stroke(wide, cap = StrokeCap.Round))
    }
    if (all) Sign(R.drawable.ic_check, 10.dp, color = accent)
  }
}
