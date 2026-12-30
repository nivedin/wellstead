package com.nivedin.dailygoals

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.util.Locale
import java.util.TimeZone

/**
 * What the three apps agree on, from the files in `fixtures/watch-sync/`. The phone's tests and the
 * Apple Watch app's `ContractTests.swift` read the same files.
 */
class ContractTest {
  private fun fixture(name: String) = javaClass.getResource("/$name")!!.readText()

  /** The watch's own workout reads and writes back to the same document, key for key and null for null. */
  @Test fun theWatchsWorkoutRoundTrips() {
    val golden = JSONObject(fixture("watch-workout.json"))
    val workout = parseWorkout(golden.toString())!!
    val written = JSONObject(workout.toJson())

    assertEquals(canonical(golden), canonical(written))

    assertTrue(workout.onPhone)
    assertEquals("kg", workout.unit)
    assertEquals(workout.exercises[2].sets[0].id, workout.stopwatch?.setId)
    assertEquals(listOf("warmup", "normal", "drop", "failure"), workout.exercises[0].sets.map { it.tag })
    assertEquals(listOf("Warm-up", "1/3", "Drop Set", "To Failure"), workout.exercises[0].sets.indices.map(workout.exercises[0]::setLabel))
    val help = workout.exercises[1]
    assertEquals("lb", help.unit)
    assertEquals("−50 × 8", formatValues(help.sets[0].weightKg, help.sets[0].reps, null, help.unitIn(workout.unit!!)))
    assertEquals(-55.0, displayWeight(stepWeight(help.sets[0].weightKg, help.step, true, "lb"), "lb"), 0.001)
    assertNull(workout.exercises[0].sets[2].weightKg)
    assertEquals(45, workout.exercises[2].sets[1].timeToReach())
    assertEquals(workout.stopwatch?.let { it.startedAt + 60_000 }, workout.stopwatchReachesAt())
  }

  /** Every case in `logic-cases.json`, which the Apple Watch app's tests answer too. */
  @Test fun theSameAnswersAsTheAppleWatch() {
    val cases = JSONObject(fixture("logic-cases.json"))
    val zone = TimeZone.getDefault()
    val locale = Locale.getDefault()
    TimeZone.setDefault(TimeZone.getTimeZone(cases.remove("zone") as String))
    Locale.setDefault(Locale.forLanguageTag(cases.remove("locale") as String))
    cases.remove("about")
    try {
      val runs = mapOf<String, (JSONArray) -> Any?>(
        "formatNumber" to { formatNumber(it.getDouble(0)) },
        "formatWeight" to { formatWeight(it.getDouble(0)) },
        "displayWeight" to { displayWeight(it.getDouble(0), it.getString(1)) },
        "stepWeight" to { stepWeight(it.double(0), it.getDouble(1), it.getBoolean(2), it.getString(3)) },
        "formatValues" to { formatValues(it.double(0), it.int(1), it.int(2), it.getString(3)) },
        "formatClock" to { formatClock(it.getLong(0)) },
        "formatMinutes" to { formatMinutes(it.getLong(0)) },
        "setsLabel" to { setsLabel(it.getInt(0)) },
        "formatVolume" to { formatVolume(it.getDouble(0), it.getString(1)) },
        "elapsed" to { Stopwatch("", it.getLong(0)).elapsed(it.getLong(1)) },
        "justReached" to { justReached(it.int(0), it.getInt(1), it.getInt(2)) },
        "timeToReach" to { SetRow("", "normal", null, null, it.int(0), null, 0, Past(null, null, it.int(1))).timeToReach() },
        "setLabel" to { args ->
          val tags = args.getJSONArray(0)
          val sets = List(tags.length()) { SetRow("$it", tags.getString(it), null, null, null, null, 0) }
          ExerciseRow("", "", "", "weight_reps", null, 0, 0.0, null, sets).setLabel(args.getInt(1))
        },
        "startOfDay" to { startOfDay(it.getLong(0)) },
        "dayLabel" to { dayLabel(it.getLong(0), it.getLong(1)) },
        "dialAt" to { Dial(it.double(0), it.getDouble(1), it.getBoolean(2)).at(it.getInt(3)) },
        "place" to { args ->
          Wheel(args.getDouble(0), args.getDouble(1), args.getDouble(2), args.getDouble(3))
            .place(args.getDouble(4), args.getInt(5))?.let { listOf(it.down, it.size, it.wide, it.tall, it.light) }
        },
        "lean" to { lean(it.getDouble(0)) },
        "heartLines" to { args ->
          val beats = args.getJSONArray(0).pairs().map { Beat(it.getLong(0), it.getInt(1)) }
          HeartPlace(args.getDouble(2), args.getDouble(3), args.getDouble(4)).lines(beats, args.getLong(1))
            .map { line -> line.map { listOf(it.x, it.y) } }
        },
        "slopes" to { slopes(it.getJSONArray(0).points()) },
        "heightAt" to { heightAt(it.getDouble(0), it.getJSONArray(1).points()) },
        "splitName" to { splitName(it.getString(0)).toList() },
      )
      // A function added to the table needs a runner here, and in `ContractTests.swift`.
      val names = cases.keys().asSequence().toSet()
      assertEquals(names, runs.keys)

      var count = 0
      for (name in names) {
        val run = runs.getValue(name)
        val list = cases.getJSONArray(name)
        for (i in 0 until list.length()) {
          val item = list.getJSONObject(i)
          val args = item.getJSONArray("in")
          val got = run(args)
          same("$name($args) gave $got", item.get("out"), got)
          count++
        }
      }
      assertTrue(count > 50)
    } finally {
      TimeZone.setDefault(zone)
      Locale.setDefault(locale)
    }
  }
}

private fun same(message: String, want: Any, got: Any?) {
  when (want) {
    JSONObject.NULL -> assertNull(message, got)
    is String, is Boolean -> assertEquals(message, want, got)
    is Number ->
      if (got is Double) assertEquals(message, want.toDouble(), got, 1e-6)
      else assertEquals(message, want.toLong(), (got as Number).toLong())
    is JSONArray -> {
      assertEquals(message, want.length(), (got as List<*>).size)
      got.forEachIndexed { i, each -> same(message, want.get(i), each) }
    }
    else -> fail("$message: $want isn't a value the table can hold")
  }
}

/** The same JSON as plain values, keys in order and numbers by value, so two documents compare by what they say. */
private fun canonical(json: Any?): Any? = when (json) {
  is JSONObject -> json.keys().asSequence().sorted().associateWith { canonical(json.get(it)) }
  is JSONArray -> List(json.length()) { canonical(json.get(it)) }
  is Number -> java.math.BigDecimal(json.toString()).stripTrailingZeros().toPlainString()
  else -> json
}

private fun JSONArray.double(index: Int): Double? = if (isNull(index)) null else getDouble(index)
private fun JSONArray.int(index: Int): Int? = if (isNull(index)) null else getInt(index)
private fun JSONArray.pairs() = List(length(), ::getJSONArray)
private fun JSONArray.points() = pairs().map { Point(it.getDouble(0), it.getDouble(1)) }
