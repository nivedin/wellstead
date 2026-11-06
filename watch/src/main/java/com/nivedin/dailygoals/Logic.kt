package com.nivedin.dailygoals

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.round

private const val KG_PER_LB = 0.45359237

/** A set's place in the workout. */
data class SetAt(val exercise: Int, val set: Int)

fun Workout.setAt(at: SetAt) = exercises[at.exercise].sets[at.set]

/** Starts a workout from a template, giving every row an id the phone will keep. */
fun Template.start(now: Long, newId: () -> String) = Workout(
  id = newId(),
  templateId = id.ifEmpty { null },
  name = name,
  startedAt = now,
  endedAt = null,
  discarded = false,
  restEndsAt = null,
  restSeconds = null,
  updatedAt = now,
  exercises = exercises.map { exercise ->
    exercise.copy(
      id = newId(),
      sets = exercise.sets.map { it.copy(id = newId(), completedAt = null, updatedAt = now) },
    )
  },
)

/** The order sets are done in: straight through, except that a superset takes turns. */
fun Workout.order(): List<SetAt> {
  val result = mutableListOf<SetAt>()
  var index = 0
  while (index < exercises.size) {
    val superset = exercises[index].supersetId
    var end = index + 1
    if (superset != null) while (end < exercises.size && exercises[end].supersetId == superset) end++
    val rounds = (index until end).maxOf { exercises[it].sets.size }
    for (round in 0 until rounds) {
      for (exercise in index until end) {
        if (round < exercises[exercise].sets.size) result += SetAt(exercise, round)
      }
    }
    index = end
  }
  return result
}

/**
 * Where to go next: the first set left to do after `page`, then any skipped before it, or past
 * the end when they're all done.
 */
fun Workout.nextPage(page: Int = -1): Int {
  val order = order()
  val later = order.indices.firstOrNull { it > page && !setAt(order[it]).done }
  return later ?: order.indices.firstOrNull { !setAt(order[it]).done } ?: order.size
}

/** The first set left to do in this exercise, or its first set. */
fun Workout.pageOf(exercise: Int): Int {
  val order = order()
  val next = order.indexOfFirst { it.exercise == exercise && !setAt(it).done }
  return if (next == -1) order.indexOfFirst { it.exercise == exercise } else next
}

val Workout.doneCount get() = exercises.sumOf { exercise -> exercise.sets.count { it.done } }
val Workout.setCount get() = exercises.sumOf { it.sets.size }

fun Workout.withSet(at: SetAt, now: Long, change: (SetRow) -> SetRow) = copy(
  exercises = exercises.mapIndexed { e, exercise ->
    if (e != at.exercise) exercise
    else exercise.copy(
      sets = exercise.sets.mapIndexed { s, set -> if (s == at.set) change(set).copy(updatedAt = now) else set },
    )
  },
)

/** Rest follows a set, or in a superset only the turn of its last exercise. */
private fun Workout.restAfter(at: SetAt): Int {
  val exercise = exercises[at.exercise]
  val superset = exercise.supersetId ?: return exercise.restSeconds
  val last = exercises.indexOfLast { it.supersetId == superset }
  return if (at.exercise == last) exercise.restSeconds else 0
}

fun Workout.complete(at: SetAt, now: Long): Workout {
  val target = exercises[at.exercise].target
  val done = withSet(at, now) {
    it.copy(
      weightKg = it.weightKg ?: target?.weightKg,
      reps = it.reps ?: target?.reps,
      seconds = it.seconds ?: target?.seconds,
      completedAt = now,
    )
  }
  val rest = restAfter(at)
  return if (rest > 0) done.withRest(now + rest * 1000L, rest, now) else done
}

/** Whether a set already holds this target, leaving nothing to try. */
fun Target.matches(set: SetRow) =
  (weightKg ?: set.weightKg) == set.weightKg && (reps ?: set.reps) == set.reps && (seconds ?: set.seconds) == set.seconds

fun Workout.uncomplete(at: SetAt, now: Long) = withSet(at, now) { it.copy(completedAt = null) }

fun Workout.withRest(endsAt: Long?, seconds: Int?, now: Long) =
  copy(restEndsAt = endsAt, restSeconds = seconds, updatedAt = now)

fun Workout.adjustRest(deltaSeconds: Int, now: Long): Workout {
  val ends = (restEndsAt ?: return this) + deltaSeconds * 1000L
  return if (ends > now) withRest(ends, max((restSeconds ?: 0) + deltaSeconds, 1), now) else withRest(null, null, now)
}

/** Takes the phone's structure, keeping whichever side edited each set and the rest last. */
fun Workout.merge(phone: Workout): Workout {
  val mine = exercises.flatMap { it.sets }.associateBy { it.id }
  val restIsMine = updatedAt > phone.updatedAt
  return phone.copy(
    onPhone = true,
    restEndsAt = if (restIsMine) restEndsAt else phone.restEndsAt,
    restSeconds = if (restIsMine) restSeconds else phone.restSeconds,
    updatedAt = max(updatedAt, phone.updatedAt),
    exercises = phone.exercises.map { exercise ->
      exercise.copy(
        sets = exercise.sets.map { set ->
          val local = mine[set.id]
          if (local != null && local.updatedAt > set.updatedAt) local else set
        },
      )
    },
  )
}

/** `70 × 5`, or `60s` for a timed set. */
fun formatValues(weightKg: Double?, reps: Int?, seconds: Int?, unit: String): String {
  seconds?.let { return "${it}s" }
  val weight = weightKg?.let { "${formatNumber(displayWeight(it, unit))} × " }.orEmpty()
  return "$weight${reps ?: "–"}"
}

/** A workout finished here, for History until the phone has it. */
fun Workout.toHistory() = HistoryEntry(
  id = id,
  name = name,
  startedAt = startedAt,
  endedAt = endedAt ?: updatedAt,
  volumeKg = exercises.flatMap { it.sets }
    .filter { it.done && it.tag != "warmup" }
    .sumOf { max(it.weightKg ?: 0.0, 0.0) * (it.reps ?: 0) },
  recordCount = 0,
  exercises = exercises.map { it.copy(sets = it.sets.filter { set -> set.done }) }.filter { it.sets.isNotEmpty() },
  templateId = templateId,
)

/** The same workout again with its sets unchecked, as Copy Workout does on the phone. */
fun HistoryEntry.copyWorkout(now: Long, newId: () -> String) =
  Template(id, name, exercises).start(now, newId).copy(templateId = templateId)

/** The phone's list, plus workouts finished here that it hasn't taken in yet, newest first. */
fun fullHistory(phone: List<HistoryEntry>, takenIn: Set<String>, finished: List<Workout>): List<HistoryEntry> {
  val known = takenIn + phone.map { it.id }
  return (phone + finished.filter { it.id !in known }.map { it.toHistory() }).sortedByDescending { it.startedAt }
}

private fun dayNumber(at: Long) = Calendar.getInstance().run {
  timeInMillis = at
  get(Calendar.YEAR) * 1000 + get(Calendar.DAY_OF_YEAR)
}

fun dayLabel(at: Long, now: Long): String {
  val yesterday = Calendar.getInstance().apply {
    timeInMillis = now
    add(Calendar.DAY_OF_YEAR, -1)
  }.timeInMillis
  return when (dayNumber(at)) {
    dayNumber(now) -> "Today"
    dayNumber(yesterday) -> "Yesterday"
    else -> SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(Date(at))
  }
}

fun formatMinutes(ms: Long): String {
  val minutes = ms / 60_000
  return if (minutes < 60) "$minutes min" else "${minutes / 60} h ${minutes % 60} min"
}

fun setsLabel(count: Int) = if (count == 1) "1 set" else "$count sets"

fun formatVolume(kg: Double, unit: String): String =
  "${NumberFormat.getIntegerInstance().format(displayWeight(kg, unit))} $unit"

fun displayWeight(kg: Double, unit: String): Double =
  if (unit == "lb") round(kg / KG_PER_LB * 10) / 10 else round(kg * 100) / 100

fun formatNumber(value: Double): String =
  if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()

/** One step of the bezel, in the display unit, never below zero. */
fun stepWeight(kg: Double?, step: Double, up: Boolean, unit: String): Double {
  val shown = displayWeight(kg ?: 0.0, unit)
  val next = max(shown + if (up) step else -step, 0.0)
  return if (unit == "lb") next * KG_PER_LB else next
}
