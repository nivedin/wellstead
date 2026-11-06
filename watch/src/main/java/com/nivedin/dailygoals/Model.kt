package com.nivedin.dailygoals

import org.json.JSONArray
import org.json.JSONObject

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
)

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
)

/** A planned workout has no template, and is one of these with an empty id. */
data class Template(val id: String, val name: String, val exercises: List<ExerciseRow>)

data class HistoryEntry(
  val id: String,
  val name: String,
  val startedAt: Long,
  val endedAt: Long,
  val volumeKg: Double,
  val recordCount: Int,
  val exercises: List<ExerciseRow>,
  val templateId: String? = null,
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
)

private fun JSONObject.long(key: String): Long? = if (isNull(key)) null else getLong(key)
private fun JSONObject.int(key: String): Int? = if (isNull(key)) null else getInt(key)
private fun JSONObject.double(key: String): Double? = if (isNull(key)) null else getDouble(key)
private fun JSONObject.text(key: String): String? = if (isNull(key)) null else getString(key)

private fun <T> JSONArray.list(item: (JSONObject) -> T): List<T> =
  List(length()) { item(getJSONObject(it)) }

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
)

private fun historyEntry(json: JSONObject) = HistoryEntry(
  id = json.getString("id"),
  name = json.getString("name"),
  startedAt = json.getLong("started_at"),
  endedAt = json.getLong("ended_at"),
  volumeKg = json.getDouble("volume_kg"),
  recordCount = json.getInt("record_count"),
  exercises = json.getJSONArray("exercises").list(::exerciseRow),
  templateId = json.text("template_id"),
)

fun parsePlan(text: String): Plan {
  val json = JSONObject(text)
  return Plan(
    unit = json.getString("unit"),
    fill = json.getString("fill"),
    text = json.getString("text"),
    upNext = json.optJSONObject("up_next")?.let { upNext ->
      UpNext(
        upNext.text("template_id"),
        upNext.text("reason"),
        upNext.optJSONObject("planned")?.let {
          Template("", it.getString("name"), it.getJSONArray("exercises").list(::exerciseRow))
        },
      )
    },
    templates = json.getJSONArray("templates").list {
      Template(it.getString("id"), it.getString("name"), it.getJSONArray("exercises").list(::exerciseRow))
    },
    // One at a time, so a row the watch can't read costs that row and not the whole plan.
    history = json.optJSONArray("history")?.let { rows ->
      List(rows.length()) { runCatching { historyEntry(rows.getJSONObject(it)) }.getOrNull() }.filterNotNull()
    }.orEmpty(),
    takenIn = json.optJSONArray("taken_in")?.let { ids -> List(ids.length(), ids::getString).toSet() }.orEmpty(),
  )
}

/** Null when no workout is running on the phone. */
fun parseWorkout(text: String): Workout? {
  if (text == "null") return null
  val json = JSONObject(text)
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
  )
}

fun Workout.toJson(): String = JSONObject()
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
