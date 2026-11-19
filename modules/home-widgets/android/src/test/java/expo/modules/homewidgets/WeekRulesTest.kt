package expo.modules.homewidgets

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

class WeekRulesTest {
  // Europe/London moves its clocks on 29 March 2026, so a week across it isn't 7 × 24 hours.
  private val zone = TimeZone.getTimeZone("Europe/London")

  private fun monday(year: Int, month: Int, day: Int): Calendar = Calendar.getInstance(zone).apply {
    clear()
    set(year, month, day)
  }

  private val written = monday(2026, Calendar.MARCH, 23)
  private val nextWeek = monday(2026, Calendar.MARCH, 30)
  private val weekAfter = monday(2026, Calendar.APRIL, 6)

  @Test
  fun keepsTheStreakThroughTheWeekWritten() {
    assertEquals(4, streakOn(written, written.timeInMillis, count = 0, streak = 4))
  }

  @Test
  fun keepsTheStreakIntoTheNextWeekAfterAWeekWithWorkouts() {
    assertEquals(4, streakOn(nextWeek, written.timeInMillis, count = 2, streak = 4))
  }

  @Test
  fun endsTheStreakOnceAWeekPassesWithoutWorkouts() {
    assertEquals(0, streakOn(nextWeek, written.timeInMillis, count = 0, streak = 3))
    assertEquals(0, streakOn(weekAfter, written.timeInMillis, count = 2, streak = 4))
  }

  @Test
  fun namesTheDaysMondayFirstInTheLocale() {
    assertEquals(listOf("M", "T", "W", "T", "F", "S", "S"), dayLetters(Locale.ENGLISH))
    assertEquals(listOf("M", "D", "M", "D", "F", "S", "S"), dayLetters(Locale.GERMAN))
  }
}
