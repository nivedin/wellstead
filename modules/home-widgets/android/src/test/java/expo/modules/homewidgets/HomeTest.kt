package expo.modules.homewidgets

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/** What the widgets make of a day, from the cases the iPhone's do too: `fixtures/home-widgets/`. */
class HomeTest {
  private val json = fixture("home-widgets/home.json")
  private val data = HomeData(json)
  private val steps = Home.stepsAfter(json, null)

  @Test
  fun everyCase() {
    assertEquals(14, data.days.size)
    for (case in fixture("home-widgets/cases.json").getJSONArray("cases").objects()) {
      val name = case.getString("name")
      val now = case.getLong("now")
      val home = Home(data, steps, case.getJSONArray("taps").objects().map(HomeTap::from))
      assertSame(name, case.longOrNull("day")?.let { data.days[it.toInt()] }, home.day(now))
      assertEquals(name, case.getInt("protein"), home.amount(HomeTap.Kind.protein, now))
      assertEquals(name, case.getInt("water"), home.amount(HomeTap.Kind.water, now))
      val walked = case.optJSONObject("steps")?.let { all ->
        Walked(all.getJSONArray("days").let { days -> List(days.length()) { days.getInt(it) } }, all.longOrNull("today")?.toInt())
      }
      assertEquals(name, walked, home.steps(now))
    }
  }

  @Test
  fun aReminderKnowsWhatsBeenLoggedSince() {
    for (case in fixture("home-widgets/cases.json").getJSONArray("reminders").objects()) {
      val home = Home(data, steps, case.getJSONArray("taps").objects().map(HomeTap::from))
      assertEquals(case.getString("name"), case.getString("is"), home.reminder(HomeTap.Kind.valueOf(case.getString("kind")), case.getLong("at")).name)
    }
  }

  @Test
  fun theAppsFileIsReadWhole() {
    assertEquals("dailygoals://start?template=template-1", data.days[0].today.start)
    assertEquals(HomeDay.Words("Tomorrow", "Pull Day"), data.days[0].today.then)
    assertEquals("Rest Day", data.days[2].today.name)
    assertNull(data.days[2].today.start)
    assertEquals(listOf("done", "rest", "open", "open", "rest", "open", "rest"), data.days[0].week.days.map { it.plate.name })
    assertEquals("day-open-lit.png", data.plate(HomeDay.Plate.open, today = true))
    assertEquals(steps, Steps.from(JSONObject(steps!!.toJson().toString())))
    val tap = HomeTap("a", HomeTap.Kind.water, 250, 1_800_000_000_000)
    assertEquals(tap, HomeTap.from(JSONObject(tap.toJson().toString())))
  }

  @Test
  fun stepsStandUntilTheyreReadAgainAndGoWithSteps() {
    val without = JSONObject(json.toString()).apply { remove("steps") }
    assertEquals(steps, Home.stepsAfter(without, steps))
    assertNull(Home.stepsAfter(without, null))
    assertNull(Home.stepsAfter(without.put("steps", JSONObject.NULL), steps))
  }

  @Test
  fun aShareOfAGoalStaysWithinIt() {
    assertEquals(0.5f, share(70, 140))
    assertEquals(1f, share(200, 140))
    assertEquals(0f, share(200, 0))
  }
}
