package com.nivedin.dailygoals

import org.json.JSONArray
import org.json.JSONObject

/** The newest shape of document this app reads, which is `WATCH_VERSION` in `src/lib/watch-sync.ts`. */
const val VERSION = 1

/** A document from a phone app newer than this one can read. */
class NewerVersion : Exception()

/** The phone's documents, as `src/lib/watch-sync.ts` defines them. Weights are in kg. */
data class Past(val weightKg: Double?, val reps: Int?, val seconds: Int?)

data class SetRow(
  val id: String,
  val tag: String,
  val weightKg: Double?,
  val reps: Int?,
  val seconds: Int?,
  val completedAt: Long?,
  val updatedAt: Long,
  val previous: Past? = null,
) {
  val done get() = completedAt != null
}

data class Target(val weightKg: Double?, val reps: Int?, val seconds: Int?, val why: String)

data class ExerciseRow(
  val id: String,
  val exerciseId: String,
  val name: String,
  val kind: String,
  val supersetId: String?,
  val restSeconds: Int,
  val step: Double,
  val target: Target?,
  val sets: List<SetRow>,
  /** What its weights are shown and stepped in, when that isn't the workout's unit. */
  val unit: String? = null,
)

/** A stopwatch counting up on a timed set since `startedAt`. It's the watch's own: the phone never sends one. */
data class Stopwatch(val setId: String, val startedAt: Long)

data class Workout(
  val id: String,
  val templateId: String?,
  val name: String,
  val startedAt: Long,
  val endedAt: Long?,
  val discarded: Boolean,
  val restEndsAt: Long?,
  val restSeconds: Int?,
  val updatedAt: Long,
  val exercises: List<ExerciseRow>,
  /** Whether the phone has shown this workout back, so its going away there means it ended. */
  val onPhone: Boolean = false,
  /** The unit it's shown in. An older phone app sends it with the plan only. */
  val unit: String? = null,
  val stopwatch: Stopwatch? = null,
)

/** A planned workout has no template, and is one of these with an empty id. `body` is the part of the body its picture shows. */
data class Template(val id: String, val name: String, val exercises: List<ExerciseRow>, val body: String? = null)

data class HistoryEntry(
  val id: String,
  val name: String,
  val startedAt: Long,
  val endedAt: Long,
  val volumeKg: Double,
  val recordCount: Int,
  val exercises: List<ExerciseRow>,
  val templateId: String? = null,
  val body: String? = null,
) {
  val setCount get() = exercises.sumOf { it.sets.size }

  /** The first two exercises, without their equipment. */
  val firstExercises get() = exercises.take(2).joinToString { it.name.substringBefore(" (") }
}

data class UpNext(val templateId: String?, val reason: String?, val planned: Template? = null)

data class Plan(
  val unit: String,
  val fill: String,
  val text: String,
  val upNext: UpNext?,
  val templates: List<Template>,
  val history: List<HistoryEntry> = emptyList(),
  val takenIn: Set<String> = emptySet(),
  /** The start of the day Up Next was picked for. Null from an older phone app. */
  val day: Long? = null,
)

private fun JSONObject.long(key: String): Long? = if (isNull(key)) null else getLong(key)
private fun JSONObject.int(key: String): Int? = if (isNull(key)) null else getInt(key)
private fun JSONObject.double(key: String): Double? = if (isNull(key)) null else getDouble(key)
private fun JSONObject.text(key: String): String? = if (isNull(key)) null else getString(key)

private fun <T> JSONArray.list(item: (JSONObject) -> T): List<T> =
  List(length()) { item(getJSONObject(it)) }

/** One at a time, so a row the watch can't read costs that row and not the whole plan. */
private fun <T : Any> JSONArray.readable(item: (JSONObject) -> T): List<T> =
  List(length()) { runCatching { item(getJSONObject(it)) }.getOrNull() }.filterNotNull()

/** A document without a version is from before they were numbered. */
private fun document(text: String) =
  JSONObject(text).also { if (it.optInt("v", VERSION) > VERSION) throw NewerVersion() }

private fun setRow(json: JSONObject, fallbackId: String, now: Long) = SetRow(
  id = json.optString("id", fallbackId),
  tag = json.getString("tag"),
  weightKg = json.double("weight_kg"),
  reps = json.int("reps"),
  seconds = json.int("seconds"),
  completedAt = if (json.has("completed_at")) json.long("completed_at") else null,
  updatedAt = json.optLong("updated_at", now),
  previous = json.optJSONObject("previous")?.let { Past(it.double("weight_kg"), it.int("reps"), it.int("seconds")) },
)

private fun exerciseRow(json: JSONObject) = ExerciseRow(
  id = json.optString("id"),
  exerciseId = json.getString("exercise_id"),
  name = json.getString("name"),
  kind = json.getString("kind"),
  supersetId = json.text("superset_id"),
  restSeconds = json.getInt("rest_seconds"),
  step = json.getDouble("step"),
  target = json.optJSONObject("target")?.let {
    Target(it.double("weight_kg"), it.int("reps"), it.int("seconds"), it.getString("why"))
  },
  sets = json.getJSONArray("sets").list { setRow(it, "", 0) },
  // Anything else, as from a newer phone app, reads as the workout's own.
  unit = json.text("unit")?.takeIf { it == "kg" || it == "lb" },
)

private fun stopwatch(json: JSONObject) =
  runCatching { Stopwatch(json.getString("set_id"), json.getLong("started_at")) }.getOrNull()

private fun historyEntry(json: JSONObject) = HistoryEntry(
  id = json.getString("id"),
  name = json.getString("name"),
  startedAt = json.getLong("started_at"),
  endedAt = json.getLong("ended_at"),
  volumeKg = json.getDouble("volume_kg"),
  recordCount = json.getInt("record_count"),
  exercises = json.getJSONArray("exercises").list(::exerciseRow),
  templateId = json.text("template_id"),
  body = json.text("body"),
)

private fun template(json: JSONObject, id: String) =
  Template(id, json.getString("name"), json.getJSONArray("exercises").list(::exerciseRow), json.text("body"))

fun parsePlan(text: String): Plan {
  val json = document(text)
  return Plan(
    unit = json.optString("unit", "kg"),
    fill = json.optString("fill", "#8C1D40"),
    text = json.optString("text", "#E0607E"),
    upNext = runCatching {
      json.optJSONObject("up_next")?.let { upNext ->
        UpNext(
          upNext.text("template_id"),
          upNext.text("reason"),
          upNext.optJSONObject("planned")?.let { template(it, "") },
        )
      }
    }.getOrNull(),
    templates = json.optJSONArray("templates")?.readable { template(it, it.getString("id")) }.orEmpty(),
    history = json.optJSONArray("history")?.readable(::historyEntry).orEmpty(),
    takenIn = json.optJSONArray("taken_in")?.let { ids -> List(ids.length(), ids::optString).toSet() }.orEmpty(),
    day = json.long("day"),
  )
}

/** Null when no workout is running on the phone. */
fun parseWorkout(text: String): Workout? {
  if (text == "null") return null
  val json = document(text)
  return Workout(
    id = json.getString("id"),
    templateId = json.text("template_id"),
    name = json.getString("name"),
    startedAt = json.getLong("started_at"),
    endedAt = json.long("ended_at"),
    discarded = json.optBoolean("discarded"),
    restEndsAt = json.long("rest_ends_at"),
    restSeconds = json.int("rest_seconds"),
    updatedAt = json.getLong("updated_at"),
    exercises = json.getJSONArray("exercises").list(::exerciseRow),
    onPhone = json.optBoolean("on_phone"),
    unit = json.text("unit"),
    stopwatch = json.optJSONObject("stopwatch")?.let(::stopwatch),
  )
}

fun Workout.toJson(): String = JSONObject()
  .put("v", VERSION)
  .put("id", id)
  .put("template_id", templateId ?: JSONObject.NULL)
  .put("name", name)
  .put("started_at", startedAt)
  .put("ended_at", endedAt ?: JSONObject.NULL)
  .put("discarded", discarded)
  .put("rest_ends_at", restEndsAt ?: JSONObject.NULL)
  .put("rest_seconds", restSeconds ?: JSONObject.NULL)
  .put("updated_at", updatedAt)
  .put("on_phone", onPhone)
  .put("unit", unit ?: JSONObject.NULL)
  // Left out when there's none, as with an exercise's unit, so the document is what it was before either.
  .putOpt("stopwatch", stopwatch?.let { JSONObject().put("set_id", it.setId).put("started_at", it.startedAt) })
  .put("exercises", JSONArray(exercises.map { it.toJson() }))
  .toString()

private fun ExerciseRow.toJson() = JSONObject()
  .put("id", id)
  .put("exercise_id", exerciseId)
  .put("name", name)
  .put("kind", kind)
  .put("superset_id", supersetId ?: JSONObject.NULL)
  .put("rest_seconds", restSeconds)
  .put("step", step)
  .putOpt("unit", unit)
  .put(
    "target",
    target?.let {
      JSONObject()
        .put("weight_kg", it.weightKg ?: JSONObject.NULL)
        .put("reps", it.reps ?: JSONObject.NULL)
        .put("seconds", it.seconds ?: JSONObject.NULL)
        .put("why", it.why)
    } ?: JSONObject.NULL,
  )
  .put(
    "sets",
    JSONArray(
      sets.map {
        JSONObject()
          .put("id", it.id)
          .put("tag", it.tag)
          .put("weight_kg", it.weightKg ?: JSONObject.NULL)
          .put("reps", it.reps ?: JSONObject.NULL)
          .put("seconds", it.seconds ?: JSONObject.NULL)
          .put("completed_at", it.completedAt ?: JSONObject.NULL)
          .put("updated_at", it.updatedAt)
          .put(
            "previous",
            it.previous?.let { past ->
              JSONObject()
                .put("weight_kg", past.weightKg ?: JSONObject.NULL)
                .put("reps", past.reps ?: JSONObject.NULL)
                .put("seconds", past.seconds ?: JSONObject.NULL)
            } ?: JSONObject.NULL,
          )
      },
    ),
  )

/** One heart-rate reading: when, in ms since the epoch on the watch's clock, and beats per minute. */
data class Beat(val at: Long, val bpm: Int)

/**
 * A `WatchHeart`: the workout's id and its readings, as written. It only reads, and never cleans:
 * the phone decides what to keep.
 */
fun parseHeart(text: String): Pair<String, List<Beat>> {
  val json = document(text)
  val samples = json.getJSONArray("samples")
  return json.getString("workout_id") to List(samples.length()) {
    samples.getJSONArray(it).let { pair -> Beat(pair.getLong(0), pair.getInt(1)) }
  }
}

fun heartJson(workoutId: String, beats: List<Beat>): String = JSONObject()
  .put("v", VERSION)
  .put("workout_id", workoutId)
  .put("samples", JSONArray(beats.map { JSONArray().put(it.at).put(it.bpm) }))
  .toString()
