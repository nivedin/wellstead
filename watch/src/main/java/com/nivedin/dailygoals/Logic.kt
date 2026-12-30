package com.nivedin.dailygoals

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.sign

private const val KG_PER_LB = 0.45359237

// Far more than can be waiting on the phone at once.
private const val ENDED_KEPT = 50

/** A set's place in the workout. */
data class SetAt(val exercise: Int, val set: Int)

fun Workout.setAt(at: SetAt) = exercises[at.exercise].sets[at.set]

/** Whether there's still a set there: the phone's copy may have dropped it since the page was drawn. */
fun Workout.has(at: SetAt) = exercises.getOrNull(at.exercise)?.sets?.getOrNull(at.set) != null

/** The unit one exercise's weights are shown, typed and stepped in: its own, else the workout's. */
fun ExerciseRow.unitIn(workout: String) = unit ?: workout

/** Whether a set has what it counts: a time for a timed one, else reps. Without it there's nothing to check. */
fun ExerciseRow.canCheck(set: SetRow) = (if (kind == "duration") set.seconds else set.reps) != null

/**
 * Starts a workout from a template, giving every row an id the phone will keep. Supersets get
 * fresh ids too, as on the phone, so the new workout's groups are its own.
 */
fun Template.start(now: Long, unit: String? = null, newId: () -> String): Workout {
  val workoutId = newId()
  val supersets = mutableMapOf<String, String>()
  return Workout(
    id = workoutId,
    templateId = id.ifEmpty { null },
    name = name,
    startedAt = now,
    endedAt = null,
    discarded = false,
    restEndsAt = null,
    restSeconds = null,
    updatedAt = now,
    exercises = exercises.map { exercise ->
      val exerciseId = newId()
      exercise.copy(
        id = exerciseId,
        supersetId = exercise.supersetId?.let { group -> supersets.getOrPut(group, newId) },
        sets = exercise.sets.map { it.copy(id = newId(), completedAt = null, updatedAt = now) },
      )
    },
    unit = unit,
  )
}

/** The order sets are done in: straight through, except that a superset takes turns, with others between its exercises too. */
fun Workout.order(): List<SetAt> {
  val result = mutableListOf<SetAt>()
  for (index in exercises.indices) {
    val superset = exercises[index].supersetId
    // The rest of a superset is done with its first exercise.
    if (superset != null && exercises.take(index).any { it.supersetId == superset }) continue
    val group = if (superset == null) listOf(index) else exercises.indices.filter { exercises[it].supersetId == superset }
    val rounds = group.maxOf { exercises[it].sets.size }
    for (round in 0 until rounds) {
      for (exercise in group) {
        if (round < exercises[exercise].sets.size) result += SetAt(exercise, round)
      }
    }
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

/** The first set left to do in this exercise, or its first set. Null when the phone left it no sets. */
fun Workout.pageOf(exercise: Int): Int? {
  val order = order()
  val next = order.indexOfFirst { it.exercise == exercise && !setAt(it).done }
  return (if (next == -1) order.indexOfFirst { it.exercise == exercise } else next).takeIf { it >= 0 }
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

/** Rest follows a set, or in a superset only the turn of its last exercise. After the last set there's nothing to rest for. */
private fun Workout.restAfter(at: SetAt): Int {
  if (doneCount == setCount) return 0
  val exercise = exercises[at.exercise]
  val superset = exercise.supersetId ?: return exercise.restSeconds
  val last = exercises.indexOfLast { it.supersetId == superset }
  return if (at.exercise == last) exercise.restSeconds else 0
}

/** Checks a set. One with nothing to log stays as it is. */
fun Workout.complete(at: SetAt, now: Long): Workout {
  if (!has(at) || !exercises[at.exercise].canCheck(setAt(at))) return this
  val done = withSet(at, now) { it.copy(completedAt = now) }
  val rest = done.restAfter(at)
  if (rest > 0) return done.withRest(now + rest * 1000L, rest, now).timingWhatsLeft()
  // Lifting again, the rest before it is over.
  return (if (restEndsAt == null) done else done.withRest(null, null, now)).timingWhatsLeft()
}

/** Whole seconds counted so far. Never below zero, as when the clock is set back. */
fun Stopwatch.elapsed(now: Long): Int = ((now - startedAt).coerceAtLeast(0) / 1000).toInt()

/** The time a stopwatch on this set is counting towards: the set's own, else last time's. Zero is none, as on the phone. */
fun SetRow.timeToReach(): Int? = (seconds ?: previous?.seconds)?.takeIf { it > 0 }

/** Whether a stopwatch got to its time between two readings, which is when to say so, once. */
fun justReached(target: Int?, before: Int, now: Int) = target != null && before < target && now >= target

/** The set the stopwatch is timing, while it's still there and not done. */
fun Workout.stopwatchAt(): SetAt? {
  val id = stopwatch?.setId ?: return null
  return order().firstOrNull { setAt(it).id == id && !setAt(it).done }
}

/** The time the running stopwatch is counting towards, if its set has one. */
fun Workout.stopwatchTarget(): Int? = stopwatchAt()?.let { setAt(it).timeToReach() }

/** When it gets there. */
fun Workout.stopwatchReachesAt(): Long? = stopwatchTarget()?.let { target -> stopwatch?.let { it.startedAt + target * 1000L } }

/** A stopwatch goes with its set: once that's checked or deleted there's nothing for it to time. */
private fun Workout.timingWhatsLeft() = if (stopwatch != null && stopwatchAt() == null) copy(stopwatch = null) else this

/** Starts counting on a timed set that isn't done, in place of any stopwatch already running. */
fun Workout.startStopwatch(at: SetAt, now: Long): Workout =
  if (!has(at) || exercises[at.exercise].kind != "duration" || setAt(at).done) this else copy(stopwatch = Stopwatch(setAt(at).id, now))

/**
 * Stops the stopwatch: its whole seconds go into the set, which is then checked as by hand. One
 * stopped before its first second was started by mistake, and leaves the set as it was.
 */
fun Workout.stopStopwatch(now: Long): Workout {
  val seconds = stopwatch?.elapsed(now) ?: return this
  val at = stopwatchAt()
  if (at == null || seconds == 0) return copy(stopwatch = null)
  return withSet(at, now) { it.copy(seconds = seconds) }.complete(at, now)
}

/**
 * A set's place among the working sets, as the phone counts them: a warm-up has none, and a drop
 * or failure set takes a number without showing it.
 */
fun ExerciseRow.setLabel(index: Int): String = when (sets[index].tag) {
  "warmup" -> "Warm-up"
  "drop" -> "Drop Set"
  "failure" -> "To Failure"
  else -> {
    val working = sets.filter { it.tag != "warmup" }
    "${working.indexOf(sets[index]) + 1}/${working.size}"
  }
}

/** The same for a list of sets, in a letter or a number: `W`, `1`, `2`, `D`, `F`. */
fun ExerciseRow.setMark(index: Int): String = when (sets[index].tag) {
  "warmup" -> "W"
  "drop" -> "D"
  "failure" -> "F"
  else -> "${sets.take(index + 1).count { it.tag != "warmup" }}"
}

/**
 * Where a set stands, for the always-on display: its place among the sets, then what's going on
 * with it. `2/4 · Rest` while a rest runs, `1/3 · Timing` under the stopwatch, `3/3 · Done`.
 */
fun Workout.glance(at: SetAt, now: Long): String {
  val set = setAt(at)
  val state = when {
    set.done -> "Done"
    stopwatch?.setId == set.id -> "Timing"
    (restEndsAt ?: 0L) > now -> "Rest"
    else -> null
  }
  return listOfNotNull(exercises[at.exercise].setLabel(at.set), state).joinToString(" · ")
}

/** Unchecks a set. A rest still running goes with it if it was the last one checked, which is what started it. */
fun Workout.uncomplete(at: SetAt, now: Long): Workout {
  if (!has(at)) return this
  val latest = exercises.flatMap { it.sets }.mapNotNull { it.completedAt }.maxOrNull()
  val startedRest = (restEndsAt ?: 0) > now && setAt(at).completedAt == latest
  val undone = withSet(at, now) { it.copy(completedAt = null) }
  return if (startedRest) undone.withRest(null, null, now) else undone
}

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
    unit = phone.unit ?: unit,
    stopwatch = stopwatch,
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
  ).timingWhatsLeft()
}

/** What to do about the workout the phone says is running. */
sealed interface FromPhone {
  data object Keep : FromPhone
  data object Clear : FromPhone
  data class Take(val workout: Workout) : FromPhone
}

/**
 * Settles the workout here with the one running on the phone, or none. The same workout merges.
 * With none here the phone's is taken up, unless it's in `ended`: finished or discarded here
 * before the phone heard, or listed by the phone as taken in. One the phone had shown back goes
 * when the phone has none, and so does one the phone lists as taken in.
 */
fun settle(mine: Workout?, phone: Workout?, ended: Set<String>): FromPhone = when {
  // The phone ended it before this watch saw it shown back.
  mine != null && mine.id != phone?.id && mine.id in ended -> FromPhone.Clear
  phone == null -> if (mine?.onPhone == true) FromPhone.Clear else FromPhone.Keep
  mine?.id == phone.id -> mine.merge(phone).let { if (it == mine) FromPhone.Keep else FromPhone.Take(it) }
  mine == null && phone.id !in ended -> FromPhone.Take(phone.copy(onPhone = true))
  else -> FromPhone.Keep
}

/**
 * The workouts ended here that are still worth remembering, oldest first. One goes once the phone
 * lists it as taken in, but not while the phone still shows it as running.
 */
fun stillEnded(ended: List<String>, takenIn: Set<String>, phoneId: String?): List<String> =
  ended.filter { it !in takenIn || it == phoneId }.takeLast(ENDED_KEPT)

/**
 * Up Next as it holds now. Its reason was for the day the phone picked it, and a pick finished
 * here since, which the phone hasn't heard of, is no longer next.
 */
fun Plan.upNextNow(now: Long, finished: List<Workout>): UpNext? {
  val pick = upNext ?: return null
  val done = finished.any {
    it.id !in takenIn &&
      if (pick.planned != null) it.templateId == null && it.name == pick.planned.name
      else it.templateId != null && it.templateId == pick.templateId
  }
  return when {
    done -> null
    day != null && day != startOfDay(now) -> pick.copy(reason = null)
    else -> pick
  }
}

/** Local midnight on the day of `at`, as the phone works it out. */
fun startOfDay(at: Long): Long = Calendar.getInstance().run {
  timeInMillis = at
  set(Calendar.HOUR_OF_DAY, 0)
  set(Calendar.MINUTE, 0)
  set(Calendar.SECOND, 0)
  set(Calendar.MILLISECOND, 0)
  timeInMillis
}

/** `70 × 5`, or `60s` for a timed set. */
fun formatValues(weightKg: Double?, reps: Int?, seconds: Int?, unit: String): String {
  seconds?.let { return "${it}s" }
  val weight = weightKg?.let { "${formatWeight(displayWeight(it, unit))} × " }.orEmpty()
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
fun HistoryEntry.copyWorkout(now: Long, unit: String? = null, newId: () -> String) =
  Template(id, name, exercises).start(now, unit, newId).copy(templateId = templateId)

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

/** `1:05`, or `1:02:05` past the hour. Never below zero, as when the phone's clock runs ahead. */
fun formatClock(seconds: Long): String {
  val s = max(seconds, 0)
  return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
}

/** A weight with a real minus when it's help from a machine, which is stored negative. */
fun formatWeight(value: Double): String = if (value < 0) "−${formatNumber(-value)}" else formatNumber(value)

/**
 * One step of the bezel, in the display unit, never past zero. Help from a machine is negative and
 * stays so: up is more of it.
 */
fun stepWeight(kg: Double?, step: Double, up: Boolean, unit: String): Double {
  val shown = displayWeight(kg ?: 0.0, unit)
  val size = max(abs(shown) + if (up) step else -step, 0.0)
  val next = if (shown < 0 && size > 0) -size else size
  return if (unit == "lb") next * KG_PER_LB else next
}

// Heart rate. The numbers are `src/lib/watch-sync.ts`'s, which the phone holds to.

/** A reading is kept at most this often, unless it's higher than every one kept before it. */
const val HEART_EVERY = 5_000L

/** The live line: the readings in the 2 minutes up to the newest. */
const val HEART_WINDOW = 120_000L

/** How long the watch answers one `/phone/heart`. */
const val HEART_LEASE = 45_000L

/** Measuring stops this long after a workout started, so a forgotten one can't run the sensor for days. */
const val HEART_LONGEST = 6 * 3_600_000L

/** A reading older than this isn't live: nothing shows it and nothing sends it. */
const val QUIET = 10_000L

/** Readings further apart than this are two stretches of the live line, never joined. */
const val LIVE_GAP = 30_000L

/** Heart rate the phone never took in is let go this long after its newest reading. */
const val HEART_FORGOTTEN = 30 * 86_400_000L

/**
 * Whether to keep `beat` after `kept`, oldest first: a real reading, later than the last kept, and
 * at least `HEART_EVERY` after it or higher than every one kept, so the highest is never lost.
 */
fun keepBeat(kept: List<Beat>, beat: Beat): Boolean {
  if (beat.bpm !in 1..300) return false
  val last = kept.lastOrNull() ?: return true
  if (beat.at <= last.at) return false
  return beat.at - last.at >= HEART_EVERY || beat.bpm > kept.maxOf { it.bpm }
}

/** The readings in the live line's window, which ends at the newest. */
fun List<Beat>.window(): List<Beat> {
  val newest = lastOrNull() ?: return emptyList()
  return filter { it.at >= newest.at - HEART_WINDOW }
}

/** The newest reading, kept or not, while it's live. */
fun liveHeart(latest: Beat?, now: Long): Beat? = latest?.takeIf { now - it.at <= QUIET }

/** The line the watch shows: the kept readings in the two minutes up to the newest reading, and that one. */
fun liveLine(kept: List<Beat>, latest: Beat): List<Beat> {
  val window = kept.takeLastWhile { it.at >= latest.at - HEART_WINDOW }
  return if (window.lastOrNull()?.let { it.at < latest.at } != false) window + latest else window
}

/**
 * Whether to send the phone the kept readings' live line now: it asked within the lease, the
 * newest reading is live, and the newest kept is `HEART_EVERY` newer than the last one sent.
 */
fun sendsLive(kept: List<Beat>, latest: Beat?, now: Long, leaseUntil: Long, lastSent: Long?): Boolean {
  if (now >= leaseUntil || liveHeart(latest, now) == null) return false
  val newest = kept.lastOrNull() ?: return false
  return lastSent == null || newest.at - lastSent >= HEART_EVERY
}

/** Whether the workout is still within the time it's measured for. */
fun Workout.measuredAt(now: Long) = now < startedAt + HEART_LONGEST

/** The readings in unbroken stretches: a new one starts wherever two are more than `gap` apart. */
fun heartRuns(beats: List<Beat>, gap: Long): List<List<Beat>> {
  val runs = mutableListOf<MutableList<Beat>>()
  for (beat in beats) {
    val run = runs.lastOrNull()
    if (run != null && beat.at - run.last().at <= gap) run += beat else runs += mutableListOf(beat)
  }
  return runs
}

/** The range a line is drawn on: the readings' own, widened about its middle to at least `least` BPM. */
fun heartScale(beats: List<Beat>, least: Int = 10): Pair<Double, Double> {
  if (beats.isEmpty()) return 0.0 to least.toDouble()
  val lo = beats.minOf { it.bpm }.toDouble()
  val hi = beats.maxOf { it.bpm }.toDouble()
  if (hi - lo >= least) return lo to hi
  val middle = (lo + hi) / 2
  return middle - least / 2.0 to middle + least / 2.0
}

/** A point on a page: across it, and down from its top. */
data class Point(val x: Double, val y: Double)

/** Where the heart's line runs on a page: between its `top` and its `low`, two minutes from the left edge to `right`. */
data class HeartPlace(val top: Double, val low: Double, val right: Double)

/** The readings up to `until` as points of the line, in stretches: over a gap longer than `LIVE_GAP` nothing is drawn. */
fun HeartPlace.lines(beats: List<Beat>, until: Long): List<List<Point>> {
  val (lo, hi) = heartScale(beats)
  return heartRuns(beats, LIVE_GAP).map { run ->
    run.map { Point(right * (1 - (until - it.at).toDouble() / HEART_WINDOW), low - (low - top) * (it.bpm - lo) / (hi - lo)) }
  }
}

/**
 * How steeply a smooth line leaves each of these points. It goes through every one, and between two of
 * them never higher than both or lower: it says no more than was measured.
 */
fun slopes(points: List<Point>): List<Double> {
  if (points.size < 2) return points.map { 0.0 }
  val wide = points.zipWithNext { a, b -> b.x - a.x }
  val rise = points.zipWithNext { a, b -> (b.y - a.y) / (b.x - a.x) }
  if (points.size == 2) return listOf(rise[0], rise[0])
  val inner = List(rise.size - 1) { i ->
    val (a, b) = rise[i] to rise[i + 1]
    val between = (a * wide[i + 1] + b * wide[i]) / (wide[i] + wide[i + 1])
    if (a * b <= 0) 0.0 else sign(a) * min(2 * min(abs(a), abs(b)), abs(between))
  }
  return listOf((3 * rise.first() - inner.first()) / 2) + inner + ((3 * rise.last() - inner.last()) / 2)
}

/** How far down the smooth line through these points is at `x`, or at its nearer end when it doesn't reach. */
fun heightAt(x: Double, points: List<Point>): Double {
  val next = points.indexOfFirst { it.x >= x }
  if (next <= 0) return (if (next == 0) points.first() else points.last()).y
  val slope = slopes(points)
  val (a, b) = points[next - 1] to points[next]
  val wide = b.x - a.x
  val t = (x - a.x) / wide
  return a.y * (1 + 2 * t) * (1 - t) * (1 - t) + slope[next - 1] * wide * t * (1 - t) * (1 - t) +
    b.y * t * t * (3 - 2 * t) - slope[next] * wide * t * t * (1 - t)
}

/** An exercise's name and what it's done with: `Bench Press` and `Barbell`. */
fun splitName(name: String): Pair<String, String?> {
  val at = name.lastIndexOf(" (")
  return if (at > 0 && name.endsWith(")")) name.take(at) to name.substring(at + 2, name.length - 1) else name to null
}

/** An exercise's name without its equipment, unless another here has the same: then only that tells them apart. */
fun Workout.shortName(exercise: ExerciseRow): String {
  val short = splitName(exercise.name).first
  val alike = exercises.any { it.name != exercise.name && splitName(it.name).first == short }
  return if (alike) exercise.name else short
}
