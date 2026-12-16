package expo.modules.homewidgets

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Locale

class WeekRulesTest {
  @Test
  fun namesTheDaysMondayFirstInTheLocale() {
    assertEquals(listOf("M", "T", "W", "T", "F", "S", "S"), dayLetters(Locale.ENGLISH))
    assertEquals(listOf("M", "D", "M", "D", "F", "S", "S"), dayLetters(Locale.GERMAN))
  }
}
