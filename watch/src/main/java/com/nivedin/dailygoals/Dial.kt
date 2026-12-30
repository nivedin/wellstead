package com.nivedin.dailygoals

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.round
import kotlin.math.sin

// The dials a set's numbers are turned on: numbers round a wheel, one of them in front under a soft
// band, as the phone's alarm has. What they hold and where each number is, but none of the drawing.
// The Apple Watch app's `Core/Dial.swift` is the same again, and both answer `logic-cases.json`.

/** One turn of a timed set's dial. */
const val SECONDS_STEP = 5

/** Which of a set's numbers a dial turns. */
enum class Field { Weight, Reps, Seconds }

/** Bodyweight work has a weight once a set carries one: added, or help from a machine. */
fun ExerciseRow.fields() = when {
  kind == "duration" -> listOf(Field.Seconds)
  kind == "weight_reps" || sets.any { (it.weightKg ?: 0.0) != 0.0 } -> listOf(Field.Weight, Field.Reps)
  else -> listOf(Field.Reps)
}

/**
 * What a dial holds: the number in front, and how far it is to the next. A weight is its size in the
 * unit it's shown in, and `help` from a machine is said with a minus. Null is a set with no number yet.
 */
data class Dial(val value: Double?, val step: Double, val help: Boolean = false) {
  /** What's written `places` on from the front, or null past its end: nothing is below zero, or comes before a "–". */
  fun at(places: Int): String? {
    if (value == null && places <= 0) return if (places == 0) "–" else null
    val size = (value ?: 0.0) + places * step
    // The last turn back stops at zero, however little is left of it.
    if (size <= -step) return null
    val shown = round(max(size, 0.0) * 100) / 100
    return if (help) formatWeight(-shown) else formatNumber(shown)
  }

  /** How many places back its first number is, which is zero, or the "–" it's at. */
  val first get() = if (value == null) 0 else -ceil(value / step - 1e-6).toInt()

  /** How many places on `next`, on a dial like it, is from the front of this one. */
  fun placesTo(next: Dial) = ((next.value ?: 0.0) - (value ?: 0.0)) / next.step
}

/** What a set holds on one of its dials, `unit` being what its weight is shown in. */
fun SetRow.dial(field: Field, exercise: ExerciseRow, unit: String) = when (field) {
  Field.Weight -> {
    val shown = weightKg?.let { displayWeight(it, unit) }
    Dial(shown?.let(::abs), exercise.step, help = (shown ?: 0.0) < 0)
  }
  Field.Reps -> Dial(reps?.toDouble(), 1.0)
  Field.Seconds -> Dial(seconds?.toDouble(), SECONDS_STEP.toDouble())
}

/** The workout with one of a set's dials turned by one, `unit` being what its weight is shown in. */
fun Workout.turned(at: SetAt, field: Field, up: Boolean, unit: String, now: Long): Workout {
  val by = if (up) 1 else -1
  return withSet(at, now) {
    when (field) {
      Field.Weight -> it.copy(weightKg = stepWeight(it.weightKg, exercises[at.exercise].step, up, unit))
      Field.Reps -> it.copy(reps = max((it.reps ?: 0) + by, 0))
      Field.Seconds -> it.copy(seconds = max((it.seconds ?: 0) + by * SECONDS_STEP, 0))
    }
  }
}

/**
 * The wheel the numbers are on, seen from the front: its `radius`, the `degrees` from one number to
 * the next, and how large the number in front is and one beside it.
 */
data class Wheel(val radius: Double, val degrees: Double, val big: Double, val near: Double) {
  /** How far the front of it moves for one number, which is how far a finger moves it. */
  val travel get() = radius * sin(degrees * PI / 180)

  /** A number in front, which comes down in size when it's as long as 102.25. */
  fun large(letters: Int) = big * when {
    letters < 5 -> 1.0
    letters == 5 -> 0.84
    letters == 6 -> 0.7
    else -> 0.6
  }

  /** Where a number so many letters long is and how it looks, `places` on from the front. Null once it's out of sight. */
  fun place(places: Double, letters: Int): Placed? {
    val turned = places * degrees
    if (abs(turned) > OUT_OF_SIGHT) return null
    val facing = cos(turned * PI / 180)
    val front = max(0.0, 1 - abs(places)).pow(1.35)
    val large = large(letters)
    return Placed(
      // A smaller number in front stands on the same line as a full-size one.
      down = radius * sin(turned * PI / 180) + (big - large) * HALF_DIGIT * front,
      size = near + (large - near) * front,
      wide = 0.9 + 0.1 * facing,
      tall = facing,
      light = 0.56 * max(0.0, (facing - 0.42) / 0.58).pow(1.1),
    )
  }
}

/** A number on a wheel: how far below the front its middle is, how large, how it's narrowed and flattened by turning away, and how light it is outside the band. */
data class Placed(val down: Double, val size: Double, val wide: Double, val tall: Double, val light: Double)

/** Past this the numbers turn away faster than they move, and run into what's above and below. */
private const val OUT_OF_SIGHT = 65

/** Half a digit's height, in its type's size. */
const val HALF_DIGIT = 0.355

/** Where a dial held `at` a place between two numbers is drawn: it leans to the nearer, so each is felt to click. */
fun lean(at: Double) = at - sin(2 * PI * at) * 0.1
