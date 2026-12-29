package expo.modules.homewidgets

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** One of the files both phones are tested against. */
internal fun fixture(path: String): JSONObject {
  val root = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "fixtures").isDirectory }
  return JSONObject(File(root, "fixtures/$path").readText())
}

internal fun JSONObject.longOrNull(key: String): Long? = if (isNull(key)) null else getLong(key)

/** What the card does with a tap, from the cases the iPhone's runs too: `fixtures/workout-card/`. */
class CardTest {
  private fun plan(rest: CardRest? = null, heldFrom: Long? = null, skip: Int = 0, quiet: Boolean = false): CardPlan {
    val json = fixture("workout-card/plan.json")
    val sets = json.getJSONArray("sets")
    repeat(skip) { sets.remove(0) }
    json.put("done", json.getInt("done") + skip)
    json.put("rest", rest?.let { JSONObject().put("from", it.from).put("to", it.to).put("quiet", it.quiet) } ?: JSONObject.NULL)
    json.put("heldFrom", heldFrom ?: JSONObject.NULL)
    json.put("quiet", quiet)
    return CardPlan(json)
  }

  private fun rest(json: JSONObject?) = json?.let { CardRest(it.getLong("from"), it.getLong("to"), it.getBoolean("quiet")) }

  @Test
  fun everyCase() {
    val cases = fixture("workout-card/cases.json").getJSONArray("cases").objects()
    assertTrue(cases.size > 5)
    for (case in cases) {
      val name = case.getString("name")
      val now = case.getLong("now")
      val plan = plan(rest(case.optJSONObject("rest")), case.longOrNull("heldFrom"), case.optInt("skip"), case.optBoolean("quiet"))
      var state = plan.opening(now)
      assertEquals(name, CardState.from(case.getJSONObject("opening")), state)
      if (case.optBoolean("silent")) assertNull(name, plan.alert(state, now))

      case.getJSONArray("taps").objects().forEachIndexed { i, step ->
        val at = "$name, tap ${i + 1}"
        val time = step.getLong("at")
        val kind = CardTap.Kind.valueOf(step.getString("kind"))
        val done = plan.tapped(kind, step.getString("set"), state, time, "id")
        assertEquals(at, step.optJSONObject("state")?.let(CardState::from), done?.first)
        if (done == null) return@forEachIndexed
        val told = step.optJSONObject("tap") ?: JSONObject()
        val tap = CardTap("id", plan.workout, step.getString("set"), kind, time, told.longOrNull("seconds")?.toInt(), told.longOrNull("to"))
        assertEquals(at, tap, done.second)
        assertEquals(at, tap, CardTap.from(JSONObject(tap.toJson().toString())))
        state = done.first
        val alert = step.optJSONObject("alert")?.let { CardAlert(it.getString("id"), it.getString("title"), it.getString("body"), it.getLong("at")) }
        assertEquals(at, alert, plan.alert(state, time))
      }
    }
  }

  @Test
  fun theAppsWordWaitsForTapsItHasNotHeardOf() {
    val plan = plan()
    val start = plan.startedAt
    var memory = CardMemory(plan, plan.opening(start), dismissed = true).tap(CardTap.Kind.log, "set-1", start + 1000, "a")!!
    val after = memory.state

    // Read before the tap was written down.
    memory = memory.take(plan, emptyList(), true, start + 1100)
    assertEquals(after, memory.state)
    assertEquals(listOf("a"), memory.taps.map { it.id })

    // A second tap while the first was being written down.
    memory = memory.tap(CardTap.Kind.skip, "set-2", start + 1200, "b")!!
    val skipped = memory.state
    memory = memory.take(plan(CardRest(start + 1000, start + 91_000, false), skip = 1), listOf("a"), true, start + 1300)
    assertEquals(skipped, memory.state)
    assertEquals(listOf("b"), memory.taps.map { it.id })
    assertEquals(plan, memory.plan)

    memory = memory.take(plan(skip = 1), listOf("a", "b"), true, start + 1400)
    assertEquals(CardMemory(plan(skip = 1), CardState(), dismissed = true), memory)
  }

  @Test
  fun aRestThatRanOutIsSaidUntilItsSeen() {
    val start = plan().startedAt
    val resting = plan(CardRest(start, start + 90_000, false), skip = 1)
    val ended = plan(skip = 1)
    val over = CardState(CardState.Phase.rest, 0, start, start + 90_000)
    val was = CardMemory(resting, resting.opening(start))

    // Ended by the app as it ran out, behind another or on a locked phone.
    val told = was.take(ended, emptyList(), false, start + 90_020)
    assertEquals(over, told.state)
    assertTrue(told.state.over(start + 90_020))
    // Another set's turn, or the app opened.
    assertEquals(CardState(), told.take(plan(skip = 2), emptyList(), false, start + 95_000).state)
    assertEquals(CardState(), told.take(ended, emptyList(), true, start + 95_000).state)
    // Skipped before its time.
    assertEquals(CardState(), was.take(ended, emptyList(), false, start + 30_000).state)
  }

  @Test
  fun memoryIsReadBackWhole() {
    val plan = plan()
    val memory = CardMemory(plan, plan.opening(plan.startedAt)).tap(CardTap.Kind.log, "set-1", plan.startedAt + 1000, "a")!!
    assertEquals(memory, CardMemory.from(memory.toString()))
    assertNotEquals(memory, CardMemory.from(memory.toString()).copy(dismissed = true))
    assertNotNull(memory.plan.sets.last().picture)
  }
}
