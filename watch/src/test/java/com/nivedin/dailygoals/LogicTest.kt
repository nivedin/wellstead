package com.nivedin.dailygoals

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

private fun set(id: String, updatedAt: Long = 0, done: Boolean = false, reps: Int = 8) =
  SetRow(id, "normal", 60.0, reps, null, if (done) updatedAt else null, updatedAt)

private fun exercise(id: String, sets: List<SetRow>, superset: String? = null, rest: Int = 90) =
  ExerciseRow(id, "e-$id", "Exercise $id", "weight_reps", superset, rest, 2.5, null, sets)

private fun workout(vararg exercises: ExerciseRow, updatedAt: Long = 0) =
  Workout("w", null, "Push", 0, null, false, null, null, updatedAt, exercises.toList())

class LogicTest {
  @Test fun startGivesEveryRowItsOwnId() {
    var next = 0
    val template = Template("t", "Push", listOf(exercise("", listOf(set(""), set("")))))
    val started = template.start(500) { "id-${next++}" }

    val ids = listOf(started.id, started.exercises[0].id) + started.exercises[0].sets.map { it.id }
    assertEquals(ids.size, ids.toSet().size)
    assertEquals("t", started.templateId)
    assertEquals(500, started.exercises[0].sets[0].updatedAt)
  }

  @Test fun startAndCopyGiveSupersetsIdsOfTheirOwn() {
    var next = 0
    val newId = { "id-${next++}" }
    val template = Template(
      "t", "Push",
      listOf(
        exercise("a", listOf(set("1")), "s1"), exercise("b", listOf(set("2")), "s1"),
        exercise("c", listOf(set("3")), "s2"), exercise("d", listOf(set("4")), "s2"), exercise("e", listOf(set("5"))),
      ),
    )
    val started = template.start(500, newId = newId)
    val copied = workout(exercise("a", listOf(set("1", 5, done = true)), "s1"), exercise("b", listOf(set("2", 5, done = true)), "s1"))
      .copy(endedAt = 900).toHistory().copyWorkout(2000, newId = newId)

    val groups = started.exercises.map { it.supersetId }
    assertEquals(groups[0], groups[1])
    assertEquals(groups[2], groups[3])
    assertNotEquals(groups[0], groups[2])
    assertNull(groups[4])
    assertTrue(groups.filterNotNull().none { it == "s1" || it == "s2" })
    assertEquals(template.exercises.size, started.exercises.size)
    assertEquals(copied.exercises[0].supersetId, copied.exercises[1].supersetId)
    assertTrue(copied.exercises[0].supersetId != null)
    assertFalse(copied.exercises[0].supersetId in listOf(groups[0], groups[2], "s1"))
  }

  @Test fun setsRunStraightThrough() {
    val w = workout(exercise("a", listOf(set("1"), set("2"))), exercise("b", listOf(set("3"))))
    assertEquals(listOf(SetAt(0, 0), SetAt(0, 1), SetAt(1, 0)), w.order())
  }

  @Test fun aSupersetTakesTurns() {
    val w = workout(
      exercise("a", listOf(set("1"), set("2")), "s"),
      exercise("b", listOf(set("3")), "s"),
      exercise("c", listOf(set("4"))),
    )
    assertEquals(listOf(SetAt(0, 0), SetAt(1, 0), SetAt(0, 1), SetAt(2, 0)), w.order())
  }

  @Test fun aSupersetTakesTurnsWithAnotherExerciseBetween() {
    val w = workout(
      exercise("a", listOf(set("1"), set("2")), "s"),
      exercise("b", listOf(set("3"))),
      exercise("c", listOf(set("4"), set("5")), "s"),
    )
    assertEquals(listOf(SetAt(0, 0), SetAt(2, 0), SetAt(0, 1), SetAt(2, 1), SetAt(1, 0)), w.order())
  }

  @Test fun nextPageSkipsDoneSets() {
    val w = workout(exercise("a", listOf(set("1", done = true, updatedAt = 1), set("2"))))
    assertEquals(1, w.nextPage())
  }

  @Test fun nextPageGoesForwardFirstThenBackToSkippedSets() {
    val w = workout(exercise("a", listOf(set("1"), set("2", 1, done = true), set("3"))))
    assertEquals(2, w.nextPage(1))
    assertEquals(0, w.nextPage(2))
  }

  @Test fun nextPageIsPastTheEndWhenAllAreDone() {
    val w = workout(exercise("a", listOf(set("1", done = true, updatedAt = 1))))
    assertEquals(1, w.nextPage())
    assertEquals(1, w.doneCount)
    assertEquals(1, w.setCount)
  }

  @Test fun completingASetStartsItsRest() {
    val w = workout(exercise("a", listOf(set("1"), set("2"))), updatedAt = 1).complete(SetAt(0, 0), 1000)
    assertTrue(w.exercises[0].sets[0].done)
    assertEquals(91_000L, w.restEndsAt)
    assertEquals(90, w.restSeconds)
    assertEquals(1000, w.updatedAt)
  }

  // The phone sends it, but the watch doesn't show it.
  @Test fun aTargetIsNeverLogged() {
    val empty = SetRow("1", "normal", null, null, null, null, 0)
    val lift = workout(exercise("a", listOf(empty)).copy(target = Target(62.5, 8, null, "Add 2.5 kg")))
    assertEquals(lift, lift.complete(SetAt(0, 0), 1000))
  }

  @Test fun aSetWithNothingToLogStaysUnchecked() {
    val empty = SetRow("1", "normal", 60.0, null, null, null, 0)
    val lift = workout(exercise("a", listOf(empty, set("2"))))
    assertEquals(lift, lift.complete(SetAt(0, 0), 1000))
    assertFalse(lift.exercises[0].canCheck(empty))
    // A timed one needs its time, whatever else it has.
    val hold = workout(exercise("a", listOf(set("1"), set("2"))).copy(kind = "duration"))
    assertEquals(hold, hold.complete(SetAt(0, 0), 1000))
    val timed = hold.withSet(SetAt(0, 0), 500) { it.copy(seconds = 45) }
    assertTrue(timed.complete(SetAt(0, 0), 1000).exercises[0].sets[0].done)
  }

  @Test fun theLastSetStartsNoRestAndEndsTheOneBefore() {
    val w = workout(exercise("a", listOf(set("1"), set("2")))).complete(SetAt(0, 0), 1000)
    assertEquals(91_000L, w.restEndsAt)
    val last = w.complete(SetAt(0, 1), 2000)
    assertTrue(last.exercises[0].sets[1].done)
    assertNull(last.restEndsAt)
    assertNull(last.restSeconds)
    assertEquals(2000, last.updatedAt)
  }

  @Test fun aSetThatIsGoneChangesNothing() {
    val w = workout(exercise("a", listOf(set("1"))))
    assertEquals(w, w.withSet(SetAt(0, 1), 1000) { it.copy(reps = 1) })
    assertEquals(w, w.withSet(SetAt(1, 0), 1000) { it.copy(reps = 1) })
    for (gone in listOf(SetAt(0, 1), SetAt(1, 0))) {
      assertEquals(w, w.complete(gone, 1000))
      assertEquals(w, w.uncomplete(gone, 1000))
      assertEquals(w, w.startStopwatch(gone, 1000))
    }
  }

  @Test fun aSupersetRestsOnlyAfterItsLastExercise() {
    val w = workout(exercise("a", listOf(set("1")), "s"), exercise("b", listOf(set("2")), "s"))
    assertNull(w.complete(SetAt(0, 0), 1000).restEndsAt)
    assertEquals(91_000L, w.complete(SetAt(1, 0), 1000).restEndsAt)
  }

  @Test fun uncompletingKeepsTheValuesAndCountsAsAnEdit() {
    val w = workout(exercise("a", listOf(set("1", done = true, updatedAt = 1)))).uncomplete(SetAt(0, 0), 2000)
    assertFalse(w.exercises[0].sets[0].done)
    assertEquals(8, w.exercises[0].sets[0].reps)
    assertEquals(2000, w.exercises[0].sets[0].updatedAt)
  }

  @Test fun adjustingRestPastZeroEndsIt() {
    val w = workout(exercise("a", listOf(set("1")))).withRest(10_000, 30, 0)
    assertEquals(25_000L, w.adjustRest(15, 5000).restEndsAt)
    assertEquals(45, w.adjustRest(15, 5000).restSeconds)
    assertNull(w.adjustRest(-15, 5000).restEndsAt)
  }

  @Test fun mergeKeepsTheNewerEditOfEachSet() {
    val mine = workout(exercise("a", listOf(set("1", 500, reps = 5), set("2", 100, reps = 5))))
    val phone = workout(exercise("a", listOf(set("1", 100, reps = 9), set("2", 500, reps = 9))))
    val sets = mine.merge(phone).exercises[0].sets
    assertEquals(5, sets[0].reps)
    assertEquals(9, sets[1].reps)
  }

  @Test fun mergeTakesThePhonesStructure() {
    val mine = workout(exercise("a", listOf(set("1"), set("2"))))
    val phone = workout(exercise("a", listOf(set("1"))), exercise("b", listOf(set("3"))))
    val merged = mine.merge(phone)
    assertEquals(listOf("a", "b"), merged.exercises.map { it.id })
    assertEquals(1, merged.exercises[0].sets.size)
    assertTrue(merged.onPhone)
  }

  @Test fun mergeKeepsTheNewerRest() {
    val mine = workout(exercise("a", listOf(set("1")))).withRest(9000, 90, 500)
    assertEquals(9000L, mine.merge(mine.copy(restEndsAt = null, updatedAt = 100)).restEndsAt)
    assertNull(mine.merge(mine.copy(restEndsAt = null, updatedAt = 900)).restEndsAt)
  }

  @Test fun mergingTwiceChangesNothing() {
    val mine = workout(exercise("a", listOf(set("1", 500, reps = 5))))
    val phone = workout(exercise("a", listOf(set("1", 100, reps = 9))))
    val once = mine.merge(phone)
    assertEquals(once, once.merge(phone))
  }

  @Test fun weightStepsInTheDisplayUnit() {
    assertEquals(62.5, stepWeight(60.0, 2.5, true, "kg"), 0.001)
    assertEquals(0.0, stepWeight(1.0, 2.5, false, "kg"), 0.001)
    assertEquals(2.5, stepWeight(null, 2.5, true, "kg"), 0.001)
    // Help from a machine: up is more help, and it never turns into added weight.
    assertEquals(-32.5, stepWeight(-30.0, 2.5, true, "kg"), 0.001)
    assertEquals(-27.5, stepWeight(-30.0, 2.5, false, "kg"), 0.001)
    assertEquals(0.0, stepWeight(-1.0, 2.5, false, "kg"), 0.001)
    assertEquals(140.0, displayWeight(stepWeight(61.235, 5.0, true, "lb"), "lb"), 0.05)
  }

  @Test fun numbersDropATrailingZero() {
    assertEquals("60", formatNumber(60.0))
    assertEquals("62.5", formatNumber(62.5))
  }

  @Test fun aWorkoutFinishedHereKeepsOnlyWhatWasDone() {
    val warmup = set("1", 1, done = true).copy(tag = "warmup", weightKg = 20.0)
    val w = workout(
      exercise("a", listOf(warmup, set("2", 1, done = true), set("3"))),
      exercise("b", listOf(set("4"))),
    ).copy(endedAt = 900)

    val entry = w.toHistory()

    assertEquals(900, entry.endedAt)
    assertEquals(480.0, entry.volumeKg, 0.001)
    assertEquals(2, entry.setCount)
    assertEquals(listOf("Exercise a"), entry.exercises.map { it.name })
  }

  @Test fun historyAddsWorkoutsThePhoneHasntTakenIn() {
    val onPhone = HistoryEntry("old", "Old", 100, 200, 0.0, 0, emptyList())
    val waiting = workout(exercise("a", listOf(set("1", 1, done = true)))).copy(id = "new", startedAt = 500, endedAt = 600)

    assertEquals(listOf("new", "old"), fullHistory(listOf(onPhone), emptySet(), listOf(waiting)).map { it.id })
  }

  @Test fun historyPrefersThePhonesCopy() {
    val onPhone = HistoryEntry("same", "Push", 100, 200, 0.0, 2, emptyList())
    val waiting = workout(exercise("a", listOf(set("1", 1, done = true)))).copy(id = "same", endedAt = 200)

    assertEquals(2, fullHistory(listOf(onPhone), emptySet(), listOf(waiting)).single().recordCount)
  }

  @Test fun historyDropsAWorkoutDeletedOnThePhone() {
    val deleted = workout(exercise("a", listOf(set("1", 1, done = true)))).copy(id = "gone", endedAt = 200)

    assertEquals(emptyList<HistoryEntry>(), fullHistory(emptyList(), setOf("gone"), listOf(deleted)))
  }

  @Test fun aPlannedWorkoutHasNoTemplate() {
    val planned = Template("", "Chest", listOf(exercise("a", listOf(set("1")))))

    assertNull(planned.start(500) { "id" }.templateId)
  }

  @Test fun copyingAWorkoutStartsItAgainUnchecked() {
    val done = workout(exercise("a", listOf(set("1", 5, done = true)))).copy(templateId = "t", endedAt = 900)
    var next = 0

    val copy = done.toHistory().copyWorkout(2000) { "new-${next++}" }

    assertEquals("t", copy.templateId)
    assertEquals("Push", copy.name)
    assertEquals(2000, copy.startedAt)
    assertEquals(null, copy.endedAt)
    assertEquals("e-a", copy.exercises.single().exerciseId)
    val copied = copy.exercises.single().sets.single()
    assertEquals(60.0, copied.weightKg)
    assertEquals(8, copied.reps)
    assertFalse(copied.done)
    assertFalse(copied.id == "1")
  }

  @Test fun historyNamesTheFirstTwoExercisesWithoutEquipment() {
    val names = listOf("Bicep Curl (Dumbbell)", "Plank", "Bench Dip")
    val rows = names.map { ExerciseRow("", "", it, "weight_reps", null, 90, 2.5, null, emptyList()) }
    val entry = HistoryEntry("a", "Arms", 0, 0, 0.0, 0, rows)

    assertEquals("Bicep Curl, Plank", entry.firstExercises)
  }

  @Test fun oneSetIsSingular() {
    assertEquals("1 set", setsLabel(1))
    assertEquals("4 sets", setsLabel(4))
  }

  @Test fun daysReadAsTodayYesterdayOrADate() {
    val now = Calendar.getInstance().apply { set(2026, Calendar.NOVEMBER, 6, 12, 0) }.timeInMillis
    val day = 24 * 60 * 60 * 1000L
    assertEquals("Today", dayLabel(now - 1000, now))
    assertEquals("Yesterday", dayLabel(now - day, now))
    assertEquals("Mon 2 Nov", dayLabel(now - 4 * day, now))
  }

  @Test fun durationsRead() {
    assertEquals("52 min", formatMinutes(52 * 60_000L))
    assertEquals("1 h 5 min", formatMinutes(65 * 60_000L))
  }

  @Test fun anExerciseOpensOnItsFirstSetLeft() {
    val w = workout(
      exercise("a", listOf(set("1"))),
      exercise("b", listOf(set("2", 1, done = true), set("3"))),
      exercise("c", listOf(set("4", 1, done = true))),
    )
    assertEquals(2, w.pageOf(1))
    assertEquals(3, w.pageOf(2))
  }

  @Test fun anExerciseWithNoSetsHasNoPage() {
    // The phone keeps an exercise whose last set was deleted.
    val w = workout(exercise("a", listOf(set("1"))), exercise("b", emptyList()))
    assertNull(w.pageOf(1))
  }

  @Test fun valuesReadLikeTheyDoOnThePhone() {
    assertEquals("70 × 5", formatValues(70.0, 5, null, "kg"))
    assertEquals("62.5 × 8", formatValues(62.5, 8, null, "kg"))
    assertEquals("−30 × 8", formatValues(-30.0, 8, null, "kg"))
    assertEquals("12", formatValues(null, 12, null, "kg"))
    assertEquals("60s", formatValues(null, null, 60, "kg"))
  }

  @Test fun aWorkoutSurvivesARoundTrip() {
    val past = Past(60.0, 8, null)
    val done = set("1", 5, done = true).copy(previous = past)
    val w = workout(exercise("a", listOf(done), "s")).withRest(9000, 90, 700)
    assertEquals(w, parseWorkout(w.toJson()))
    assertNotEquals(w.copy(onPhone = true), parseWorkout(w.toJson()))
  }

  @Test fun theSamePhoneTextParses() {
    assertNull(parseWorkout("null"))
    val plan = parsePlan(
      """{"unit":"kg","fill":"#8C1D40","text":"#E0607E","up_next":{"template_id":"t","reason":"Chest recovered"},"templates":[{"id":"t","name":"Push","exercises":[
        {"exercise_id":"e","name":"Bench","kind":"weight_reps","superset_id":null,"rest_seconds":120,
         "step":2.5,"target":{"weight_kg":62.5,"reps":8,"seconds":null,"why":"Add 2.5 kg"},
         "sets":[{"tag":"normal","weight_kg":60,"reps":8,"seconds":null,"previous":{"weight_kg":60,"reps":6,"seconds":null}}]}]}]}""",
    )
    val bench = plan.templates[0].exercises[0]
    assertEquals(62.5, bench.target?.weightKg)
    assertEquals(60.0, bench.sets[0].weightKg)
    assertNull(bench.sets[0].completedAt)
    assertEquals(6, bench.sets[0].previous?.reps)
    assertEquals("Chest recovered", plan.upNext?.reason)
    assertEquals(emptyList<HistoryEntry>(), plan.history)
  }

  @Test fun aWorkoutEndedHereIsNotTakenUpAgainFromAPhoneThatHasntHeard() {
    val p = workout(exercise("a", listOf(set("1")))).copy(id = "p", onPhone = true)
    val phone = p.copy(onPhone = false)
    // P is finished here while the phone, its app closed, still shows it running.
    var ended = listOf("p")
    assertEquals(FromPhone.Keep, settle(null, phone, ended.toSet()))

    // A second workout is started and ended here: P is still remembered.
    val q = workout(exercise("a", listOf(set("2")))).copy(id = "q")
    assertEquals(FromPhone.Keep, settle(q, phone, ended.toSet()))
    ended = stillEnded(ended + "q", emptySet(), "p")
    assertEquals(listOf("p", "q"), ended)
    assertEquals(FromPhone.Keep, settle(null, phone, ended.toSet()))

    // The phone takes P in. It's forgotten only once the phone no longer shows it.
    assertEquals(listOf("p", "q"), stillEnded(ended, setOf("p"), "p"))
    assertEquals(listOf("q"), stillEnded(ended, setOf("p"), null))
  }

  @Test fun theSameWorkoutOnThePhoneMerges() {
    val mine = workout(exercise("a", listOf(set("1", 500, reps = 5))))
    val phone = workout(exercise("a", listOf(set("1", 100, reps = 9))))
    val taken = settle(mine, phone, emptySet()) as FromPhone.Take
    assertEquals(5, taken.workout.exercises[0].sets[0].reps)
    assertTrue(taken.workout.onPhone)
    assertEquals(FromPhone.Keep, settle(taken.workout, phone, emptySet()))
  }

  @Test fun aWorkoutStartedOnThePhoneIsTakenUp() {
    val phone = workout(exercise("a", listOf(set("1"))))
    assertEquals(FromPhone.Take(phone.copy(onPhone = true)), settle(null, phone, emptySet()))
  }

  @Test fun anotherWorkoutOnThePhoneWaits() {
    val mine = workout(exercise("a", listOf(set("1"))))
    val phone = mine.copy(id = "other")
    assertEquals(FromPhone.Keep, settle(mine, phone, emptySet()))
  }

  @Test fun aWorkoutThePhoneEndedGoesButOneItNeverShowedStays() {
    val mine = workout(exercise("a", listOf(set("1"))))
    assertEquals(FromPhone.Clear, settle(mine.copy(onPhone = true), null, emptySet()))
    assertEquals(FromPhone.Keep, settle(mine, null, emptySet()))
    assertEquals(FromPhone.Clear, settle(mine, null, setOf(mine.id)))
    assertEquals(FromPhone.Clear, settle(mine, mine.copy(id = "other"), setOf(mine.id)))
    assertEquals(FromPhone.Keep, settle(null, null, emptySet()))
  }

  @Test fun onlyTheLatestEndedWorkoutsAreRemembered() {
    val ended = (1..60).map { "w$it" }
    val kept = stillEnded(ended, emptySet(), null)
    assertEquals(50, kept.size)
    assertEquals("w60", kept.last())
  }

  @Test fun uncheckingTheSetThatStartedARestEndsIt() {
    val w = workout(exercise("a", listOf(set("1"), set("2"), set("3"))))
      .complete(SetAt(0, 0), 1000)
      .complete(SetAt(0, 1), 2000)
    assertEquals(92_000L, w.restEndsAt)

    val earlier = w.uncomplete(SetAt(0, 0), 3000)
    assertEquals(92_000L, earlier.restEndsAt)

    val latest = w.uncomplete(SetAt(0, 1), 3000)
    assertNull(latest.restEndsAt)
    assertNull(latest.restSeconds)
    assertEquals(3000, latest.updatedAt)
  }

  @Test fun uncheckingAfterRestIsOverLeavesItAlone() {
    val w = workout(exercise("a", listOf(set("1"), set("2")))).complete(SetAt(0, 0), 1000)
    assertEquals(91_000L, w.uncomplete(SetAt(0, 0), 95_000).restEndsAt)
  }

  @Test fun setsAreNumberedAmongAllButWarmUps() {
    val tags = listOf("warmup", "normal", "drop", "failure", "normal")
    val e = exercise("a", tags.mapIndexed { i, tag -> set("$i").copy(tag = tag) })
    assertEquals(listOf("Warm-up", "1/4", "Drop Set", "To Failure", "4/4"), tags.indices.map(e::setLabel))
  }

  @Test fun aListOfSetsMarksEachWithALetterOrItsNumber() {
    val sets = listOf("warmup", "normal", "drop", "failure", "normal").mapIndexed { i, tag -> set("$i").copy(tag = tag) }
    assertEquals(listOf("W", "1", "D", "F", "4"), sets.indices.map(exercise("a", sets)::setMark))
  }

  @Test fun aNameGoesWithoutItsEquipmentUnlessThatsWhatTellsTwoApart() {
    val (bar, bells, row) = listOf("Bench Press (Barbell)", "Bench Press (Dumbbell)", "Row (Barbell)").map { exercise(it, emptyList()).copy(name = it) }
    assertEquals("Bench Press", workout(bar, row, bar).shortName(bar))
    assertEquals("Bench Press (Barbell)", workout(bar, row, bells).shortName(bar))
    assertEquals("Row", workout(bar, row, bells).shortName(row))
  }

  @Test fun aSetHasADialForEachNumberItsLoggedIn() {
    val lifted = exercise("a", listOf(set("1").copy(weightKg = null)))
    assertEquals(listOf(Field.Weight, Field.Reps), lifted.fields())
    assertEquals(listOf(Field.Seconds), lifted.copy(kind = "duration").fields())
    val bodyweight = lifted.copy(kind = "reps")
    assertEquals(listOf(Field.Reps), bodyweight.fields())
    // Until a set has some weight added, or taken off by a machine.
    assertEquals(listOf(Field.Weight, Field.Reps), bodyweight.copy(sets = listOf(set("1").copy(weightKg = -20.0))).fields())
  }

  @Test fun aDialIsTurnedInWhatItsNumbersAreShownIn() {
    val at = SetAt(0, 0)
    val w = workout(exercise("a", listOf(set("1", reps = 1).copy(weightKg = 60.0))).copy(step = 2.5))
    fun Workout.dialOf(field: Field, unit: String) = setAt(at).dial(field, exercises[0], unit)

    assertEquals(Dial(60.0, 2.5), w.dialOf(Field.Weight, "kg"))
    val up = w.turned(at, Field.Weight, true, "kg", 9)
    assertEquals(Dial(62.5, 2.5), up.dialOf(Field.Weight, "kg"))
    assertEquals(9L, up.setAt(at).updatedAt)
    assertEquals(1.0, w.dialOf(Field.Weight, "kg").placesTo(up.dialOf(Field.Weight, "kg")), 1e-9)
    val pounds = w.dialOf(Field.Weight, "lb").placesTo(w.turned(at, Field.Weight, false, "lb", 9).dialOf(Field.Weight, "lb"))
    assertEquals(-1.0, pounds, 1e-9)

    val none = w.turned(at, Field.Reps, false, "kg", 9)
    assertEquals(0, none.setAt(at).reps)
    assertEquals(none.setAt(at).reps, none.turned(at, Field.Reps, false, "kg", 10).setAt(at).reps)
    val held = workout(plank(timed("1", seconds = null)))
    assertEquals(5, held.turned(at, Field.Seconds, true, "kg", 9).setAt(at).seconds)
  }

  @Test fun aDialEndsAtZeroOrWhereItHasNoNumber() {
    assertEquals(-24, Dial(60.0, 2.5).first)
    // The last turn back is a short one.
    assertEquals(-2, Dial(3.0, 2.5).first)
    assertEquals(0, Dial(null, 1.0).first)
  }

  @Test fun aClockNeverRunsBelowZero() {
    assertEquals("0:00", formatClock(-3))
    assertEquals("1:05", formatClock(65))
    assertEquals("1:02:05", formatClock(3725))
  }

  private fun plan(upNext: UpNext?, day: Long?, takenIn: Set<String> = emptySet()) = Plan(
    "kg", "#8C1D40", "#E0607E", upNext, listOf(Template("t", "Push", emptyList())), emptyList(), takenIn, day,
  )

  @Test fun upNextKeepsItsReasonOnlyForItsDay() {
    val now = Calendar.getInstance().apply { set(2026, Calendar.NOVEMBER, 6, 12, 0) }.timeInMillis
    val pick = UpNext("t", "Chest recovered")
    assertEquals(pick, plan(pick, startOfDay(now)).upNextNow(now, emptyList()))
    assertEquals(pick, plan(pick, startOfDay(now)).upNextNow(now + 60_000, emptyList()))
    assertEquals(UpNext("t", null), plan(pick, startOfDay(now)).upNextNow(now + 24 * 60 * 60 * 1000L, emptyList()))
    // An older phone app doesn't say which day.
    assertEquals(pick, plan(pick, null).upNextNow(now, emptyList()))
    assertNull(plan(null, startOfDay(now)).upNextNow(now, emptyList()))
  }

  @Test fun upNextGoesOnceItsBeenDoneHere() {
    val pick = UpNext("t", "Chest recovered")
    val done = workout(exercise("a", listOf(set("1", 1, done = true)))).copy(templateId = "t", endedAt = 900)
    assertNull(plan(pick, null).upNextNow(0, listOf(done)))
    assertEquals(pick, plan(pick, null).upNextNow(0, listOf(done.copy(templateId = "other"))))
    // The phone has it now, and picked again knowing so.
    assertEquals(pick, plan(pick, null, setOf("w")).upNextNow(0, listOf(done)))

    val planned = UpNext(null, null, Template("", "Chest", emptyList()))
    assertNull(plan(planned, null).upNextNow(0, listOf(done.copy(templateId = null, name = "Chest"))))
    assertEquals(planned, plan(planned, null).upNextNow(0, listOf(done.copy(templateId = null))))
  }

  @Test fun theUnitTravelsWithTheWorkout() {
    val template = Template("t", "Push", listOf(exercise("", listOf(set("")))))
    val mine = template.start(500, "lb") { "id" }
    assertEquals("lb", mine.unit)
    assertEquals("lb", parseWorkout(mine.toJson())?.unit)
    // An older phone app doesn't send one; a newer one's is the one to show.
    assertEquals("lb", mine.merge(mine.copy(unit = null)).unit)
    assertEquals("kg", mine.merge(mine.copy(unit = "kg")).unit)
  }

  @Test fun aTemplateThatWontReadCostsOnlyItself() {
    val plan = parsePlan(
      """{"unit":"kg","fill":"#8C1D40","text":"#E0607E","up_next":{"template_id":"t","reason":null,"planned":{"exercises":7}},
        "templates":[{"id":"bad","name":"Broken","exercises":[{"name":"No id"}]},{"id":"t","name":"Push","exercises":[]}],
        "history":[{"id":"bad"}],"taken_in":["a"],"day":86400000}""",
    )
    assertEquals(listOf("t"), plan.templates.map { it.id })
    assertNull(plan.upNext)
    assertEquals(setOf("a"), plan.takenIn)
    assertEquals(86_400_000L, plan.day)
  }

  @Test fun aDocumentFromANewerPhoneAppIsRefusedAndAnOlderOneRead() {
    val newer = VERSION + 1
    assertThrows(NewerVersion::class.java) { parsePlan("""{"v":$newer,"templates":[]}""") }
    assertThrows(NewerVersion::class.java) { parseWorkout("""{"v":$newer,"id":"w"}""") }
    assertEquals(emptyList<Template>(), parsePlan("""{"v":$VERSION,"templates":[]}""").templates)
    assertNull(parsePlan("""{"unit":"lb","fill":"#000000","text":"#FFFFFF","templates":[]}""").day)
  }

  @Test fun anExerciseKeepsItsOwnUnit() {
    fun row(unit: String) =
      """{"exercise_id":"e","name":"Leg Press","kind":"weight_reps","superset_id":null,"rest_seconds":90,"step":10,$unit
        "target":null,"sets":[{"tag":"normal","weight_kg":45.359237,"reps":10,"seconds":null,"previous":null}]}"""
    val units = listOf(""""unit":"lb",""", "", """"unit":null,""", """"unit":"stone",""")
    val plan = parsePlan(
      """{"unit":"kg","templates":[{"id":"t","name":"Legs","exercises":[${units.joinToString(",", transform = ::row)}]}],
        "history":[{"id":"h","template_id":null,"name":"Legs","started_at":1,"ended_at":2,"volume_kg":0,"record_count":0,
          "exercises":[${row(units[0])}]}]}""",
    )
    // Absent, null or anything this app doesn't know is the workout's own unit.
    assertEquals(listOf("lb", null, null, null), plan.templates.single().exercises.map { it.unit })

    val started = plan.templates.single().start(500, plan.unit) { "id" }
    val read = parseWorkout(started.toJson())!!
    assertEquals(started, read)
    assertEquals(listOf("lb", "kg", "kg", "kg"), read.exercises.map { it.unitIn(read.unit!!) })
    // Only an exercise with a unit of its own says so, which leaves the others as an older phone app knows them.
    val sent = org.json.JSONObject(started.toJson()).getJSONArray("exercises")
    assertEquals(listOf(true, false, false, false), List(sent.length()) { sent.getJSONObject(it).has("unit") })

    val again = plan.history.single().copyWorkout(900, plan.unit) { "id" }
    assertEquals("lb", again.exercises.single().unit)
    assertEquals("lb", again.copy(endedAt = 950).complete(SetAt(0, 0), 920).toHistory().exercises.single().unit)
    // The phone's exercise is the one kept, with its unit or without.
    assertNull(again.merge(again.copy(exercises = again.exercises.map { it.copy(unit = null) })).exercises.single().unit)
  }

  @Test fun anExercisesWeightsReadAndStepInItsUnit() {
    val press = exercise("a", listOf(set("1").copy(weightKg = 45.359237))).copy(unit = "lb", step = 10.0)
    val shownIn = press.unitIn("kg")
    assertEquals("lb", shownIn)
    assertEquals("kg", exercise("b", emptyList()).unitIn("kg"))
    assertEquals("100 × 8", press.sets[0].run { formatValues(weightKg, reps, seconds, shownIn) })
    assertEquals(110.0, displayWeight(stepWeight(press.sets[0].weightKg, press.step, true, shownIn), shownIn), 0.001)
  }

  private fun timed(id: String, seconds: Int? = 60, done: Boolean = false) =
    SetRow(id, "normal", null, null, seconds, if (done) 1 else null, 0)

  private fun plank(vararg sets: SetRow) = exercise("p", sets.toList()).copy(kind = "duration")

  @Test fun aStopwatchCountsWholeSecondsFromItsStart() {
    val running = Stopwatch("1", 10_000)
    assertEquals(0, running.elapsed(10_999))
    assertEquals(1, running.elapsed(11_000))
    assertEquals(95, running.elapsed(105_400))
    // The clock was set back.
    assertEquals(0, running.elapsed(4000))
  }

  @Test fun aStopwatchCountsTowardsTheSetsTimeElseLastTimes() {
    assertEquals(60, timed("1").timeToReach())
    assertEquals(45, timed("1", null).copy(previous = Past(null, null, 45)).timeToReach())
    assertNull(timed("1", 0).copy(previous = Past(null, null, 45)).timeToReach())
    assertEquals(60, timed("1").copy(previous = Past(null, null, 45)).timeToReach())
    assertNull(timed("1", null).timeToReach())
  }

  @Test fun reachingTheTimeIsSaidOnce() {
    assertFalse(justReached(60, 58, 59))
    assertTrue(justReached(60, 59, 60))
    assertFalse(justReached(60, 60, 61))
    // The screen was off as it passed.
    assertTrue(justReached(60, 10, 75))
    assertFalse(justReached(null, 59, 60))
  }

  @Test fun aStopwatchStartsOnATimedSetLeftToDo() {
    val w = workout(plank(timed("1", done = true), timed("2"), timed("3")), exercise("a", listOf(set("4"))))
    assertNull(w.startStopwatch(SetAt(0, 0), 1000).stopwatch)
    assertNull(w.startStopwatch(SetAt(1, 0), 1000).stopwatch)

    val running = w.startStopwatch(SetAt(0, 1), 1000)
    assertEquals(Stopwatch("2", 1000), running.stopwatch)
    assertEquals(SetAt(0, 1), running.stopwatchAt())
    assertEquals(60, running.stopwatchTarget())
    assertEquals(61_000L, running.stopwatchReachesAt())
    // Nothing the phone needs to hear of.
    assertEquals(w.updatedAt, running.updatedAt)
    // Only one runs: another takes its place.
    assertEquals(Stopwatch("3", 5000), running.startStopwatch(SetAt(0, 2), 5000).stopwatch)
  }

  @Test fun aStopwatchWithNoTimeToReachHasNoAlarm() {
    val w = workout(plank(timed("1", null))).startStopwatch(SetAt(0, 0), 1000)
    assertNull(w.stopwatchTarget())
    assertNull(w.stopwatchReachesAt())
    assertNull(workout(plank(timed("1"))).stopwatchReachesAt())
  }

  @Test fun stoppingWritesTheTimeAndChecksTheSetAsByHand() {
    val w = workout(plank(timed("1"), timed("2")), updatedAt = 1).startStopwatch(SetAt(0, 0), 1000)
    val stopped = w.stopStopwatch(73_900)
    val byHand = w.withSet(SetAt(0, 0), 73_900) { it.copy(seconds = 72) }.complete(SetAt(0, 0), 73_900)

    assertEquals(72, stopped.exercises[0].sets[0].seconds)
    assertEquals(73_900L, stopped.exercises[0].sets[0].completedAt)
    assertEquals(73_900L + 90_000, stopped.restEndsAt)
    assertNull(stopped.stopwatch)
    assertEquals(byHand, stopped)
    assertEquals(stopped, stopped.stopStopwatch(80_000))
  }

  @Test fun aStopwatchStoppedBeforeASecondLeavesTheSetAlone() {
    val w = workout(plank(timed("1")))
    assertEquals(w, w.startStopwatch(SetAt(0, 0), 1000).stopStopwatch(1900))
  }

  @Test fun aStopwatchGoesWhenItsSetIsCheckedOrDeleted() {
    val w = workout(plank(timed("1"), timed("2"))).startStopwatch(SetAt(0, 0), 1000)
    // By hand, which keeps the time the set had.
    val checked = w.complete(SetAt(0, 0), 5000)
    assertNull(checked.stopwatch)
    assertEquals(60, checked.exercises[0].sets[0].seconds)
    // Another set checked leaves it running.
    assertEquals(w.stopwatch, w.complete(SetAt(0, 1), 5000).stopwatch)

    val onPhone = workout(plank(timed("1"), timed("2")))
    assertEquals(w.stopwatch, w.merge(onPhone).stopwatch)
    assertEquals(FromPhone.Keep, settle(w.copy(onPhone = true), onPhone, emptySet()))
    val checkedThere = workout(plank(timed("1", done = true).copy(updatedAt = 9), timed("2")))
    assertNull(w.merge(checkedThere).stopwatch)
    assertNull(w.merge(workout(plank(timed("2")))).stopwatch)
  }

  @Test fun aRunningStopwatchIsKeptWithTheWorkout() {
    val w = workout(plank(timed("1"))).startStopwatch(SetAt(0, 0), 1000)
    assertEquals(w, parseWorkout(w.toJson()))
    assertFalse(org.json.JSONObject(w.stopStopwatch(9000).toJson()).has("stopwatch"))
    // One that won't read costs the stopwatch, not the workout.
    val broken = org.json.JSONObject(w.toJson()).put("stopwatch", org.json.JSONObject().put("set_id", 7))
    assertEquals(w.copy(stopwatch = null), parseWorkout(broken.toString()))
  }

  @Test fun theAlwaysOnDisplaySaysWhereASetStands() {
    val w = workout(exercise("a", listOf(set("1", 1000, done = true), set("2"))), plank(timed("3")))
    assertEquals("1/2 · Done", w.glance(SetAt(0, 0), 2000))
    assertEquals("2/2", w.glance(SetAt(0, 1), 2000))
    // A rest shows on the set it leads to, until its time has gone by.
    val resting = w.withRest(60_000, 58, 2000)
    assertEquals("2/2 · Rest", resting.glance(SetAt(0, 1), 59_999))
    assertEquals("2/2", resting.glance(SetAt(0, 1), 60_000))
    assertEquals("1/1 · Timing", w.startStopwatch(SetAt(1, 0), 3000).glance(SetAt(1, 0), 4000))
  }

  /** `src/db/watch.test.ts` writes this file, in `fixtures/watch-sync/`, from what the phone really sends. */
  @Test fun whatThePhoneSendsReads() {
    val sent = org.json.JSONObject(javaClass.getResource("/phone.json")!!.readText())
    val plan = parsePlan(sent.getJSONObject("plan").toString())
    val workout = parseWorkout(sent.getJSONObject("workout").toString())!!

    assertEquals("kg", plan.unit)
    assertEquals(1_793_923_200_000L, plan.day)
    assertEquals("Chest recovered", plan.upNext?.reason)
    val push = plan.templates.single()
    assertEquals(plan.upNext?.templateId, push.id)
    assertEquals("Bench Press (Barbell)", push.exercises.single().name)
    assertEquals(120, push.exercises.single().restSeconds)
    assertEquals(2.5, push.exercises.single().step, 0.0)
    assertEquals(55.0, push.exercises.single().target?.weightKg)
    assertEquals(Past(60.0, 8, null), push.exercises.single().sets.single().previous)
    assertEquals("chest", push.body)
    val past = plan.history.single()
    assertEquals(push.id, past.templateId)
    assertEquals("chest", past.body)
    assertEquals(480.0, past.volumeKg, 0.0)
    assertEquals(setOf(past.id), plan.takenIn)

    assertEquals("kg", workout.unit)
    assertEquals(push.id, workout.templateId)
    assertNull(workout.endedAt)
    val sets = workout.exercises.single().sets
    assertEquals(listOf(true, false), sets.map { it.done })
    assertEquals(Past(60.0, 8, null), sets[0].previous)
    assertEquals(workout, parseWorkout(workout.toJson()))
    // Started from the plan, it's a workout the phone's own would merge with.
    val started = push.start(500, plan.unit) { "id" }
    assertEquals(started.exercises.single().exerciseId, workout.exercises.single().exerciseId)
  }

  @Test fun keepBeatKeepsOneEvery5sAndEveryNewHigh() {
    val kept = mutableListOf<Beat>()
    fun offer(at: Long, bpm: Int) = keepBeat(kept, Beat(at, bpm)).also { if (it) kept += Beat(at, bpm) }

    assertTrue(offer(0, 100))
    assertFalse(offer(1_000, 99))
    assertTrue(offer(2_000, 120)) // higher than every one kept
    assertFalse(offer(3_000, 120)) // as high, not higher
    assertTrue(offer(7_000, 90)) // 5 s after the last kept
    assertFalse(offer(7_000, 150)) // not after the last kept
    assertFalse(offer(6_000, 150))
    assertFalse(offer(20_000, 0))
    assertFalse(offer(20_000, -1))
    assertFalse(offer(20_000, 301))
    assertTrue(offer(20_000, 300))
    assertEquals(listOf(0L, 2_000L, 7_000L, 20_000L), kept.map { it.at })
  }

  @Test fun theLiveLineIsTheTwoMinutesUpToTheNewest() {
    val beats = listOf(Beat(0, 90), Beat(9_999, 91), Beat(10_000, 92), Beat(70_000, 93), Beat(130_000, 94))
    assertEquals(listOf(10_000L, 70_000L, 130_000L), beats.window().map { it.at })
    assertEquals(emptyList<Beat>(), emptyList<Beat>().window())
  }

  @Test fun aReadingIsLiveForQuiet() {
    assertEquals(120, liveHeart(Beat(1_000, 120), 1_000 + QUIET)?.bpm)
    assertNull(liveHeart(Beat(1_000, 120), 1_001 + QUIET))
    assertNull(liveHeart(null, 0))
  }

  @Test fun theWatchShowsTheNewestReadingAfterWhatsKept() {
    val kept = listOf(Beat(0, 90), Beat(5_000, 91), Beat(125_000, 92))
    assertEquals(listOf(125_000L, 127_000L), liveLine(kept, Beat(127_000, 93)).map { it.at })
    assertEquals(listOf(5_000L, 125_000L), liveLine(kept, Beat(125_000, 92)).map { it.at })
    assertEquals(listOf(Beat(1, 60)), liveLine(emptyList(), Beat(1, 60)))
  }

  @Test fun theWatchSendsWhileTheLeaseLastsAndOnlyWhatsNew() {
    val asked = 100_000L
    val until = asked + HEART_LEASE
    val kept = listOf(Beat(asked - 2_000, 120))
    val latest = kept.last()

    assertTrue(sendsLive(kept, latest, asked, until, lastSent = null))
    assertFalse(sendsLive(kept, latest, asked + 1_000, until, lastSent = asked - 2_000)) // already sent
    val later = Beat(asked + 3_000, 121)
    assertTrue(sendsLive(kept + later, later, asked + 3_000, until, lastSent = asked - 2_000))
    val high = Beat(asked + 1_000, 140)
    assertFalse(sendsLive(kept + high, high, asked + 1_000, until, lastSent = asked - 2_000)) // under 5 s
    assertFalse(sendsLive(kept, latest, until, until, lastSent = null)) // the lease has run out
    assertTrue(sendsLive(kept, Beat(until - 1, 120), until - 1, until, lastSent = null))
    assertFalse(sendsLive(kept, latest, asked - 2_000 + QUIET + 1, until, lastSent = null)) // no live reading
    assertFalse(sendsLive(emptyList(), Beat(asked, 120), asked, until, lastSent = null)) // nothing kept yet
  }

  @Test fun measuringStopsSixHoursAfterTheStart() {
    val started = workout().copy(startedAt = 1_000)
    assertTrue(started.measuredAt(1_000 + HEART_LONGEST - 1))
    assertFalse(started.measuredAt(1_000 + HEART_LONGEST))
  }

  @Test fun heartRunsBreakAtGapsAndKeepLoneReadings() {
    val beats = listOf(Beat(0, 90), Beat(30_000, 91), Beat(60_001, 92), Beat(200_000, 93), Beat(205_000, 94))
    assertEquals(listOf(2, 1, 2), heartRuns(beats, LIVE_GAP).map { it.size })
    assertEquals(emptyList<List<Beat>>(), heartRuns(emptyList(), LIVE_GAP))
  }

  @Test fun heartScaleIsAtLeastTenWide() {
    assertEquals(110.0 to 140.0, heartScale(listOf(Beat(0, 110), Beat(1, 140))))
    assertEquals(115.0 to 125.0, heartScale(listOf(Beat(0, 118), Beat(1, 122))))
    assertEquals(115.0 to 125.0, heartScale(listOf(Beat(0, 120))))
  }

  @Test fun whatTheWatchSendsOfTheHeartReads() {
    val text = javaClass.getResource("/watch-heart.json")!!.readText()
    val (id, beats) = parseHeart(text)

    // Read as written, nothing cleaned: the phone decides what to keep.
    assertEquals("id-heart-workout", id)
    assertEquals(7, beats.size)
    assertEquals(Beat(1_794_938_410_000L, 0), beats[3])
    // Written back key for key. Each side's own toString, so spacing and order don't count.
    val written = org.json.JSONObject(heartJson(id, beats))
    val fixture = org.json.JSONObject(text)
    assertEquals(fixture.keys().asSequence().toSet(), written.keys().asSequence().toSet())
    fixture.keys().forEach { assertEquals(fixture.get(it).toString(), written.get(it).toString()) }
  }

  @Test fun heartFromANewerPhoneAppWaits() {
    assertThrows(NewerVersion::class.java) { parseHeart("""{"v":${VERSION + 1},"workout_id":"w","samples":[]}""") }
    assertEquals("w" to listOf(Beat(1, 60)), parseHeart("""{"workout_id":"w","samples":[[1,60]]}"""))
  }
}
