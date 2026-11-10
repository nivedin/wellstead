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
    val w = workout(exercise("a", listOf(set("1"))), updatedAt = 1).complete(SetAt(0, 0), 1000)
    assertTrue(w.exercises[0].sets[0].done)
    assertEquals(91_000L, w.restEndsAt)
    assertEquals(90, w.restSeconds)
    assertEquals(1000, w.updatedAt)
  }

  @Test fun completingAnEmptySetTakesTheTarget() {
    val empty = SetRow("1", "normal", null, null, null, null, 0)
    val target = Target(62.5, 8, null, "Add 2.5 kg")
    val w = workout(exercise("a", listOf(empty)).copy(target = target)).complete(SetAt(0, 0), 1000)
    assertEquals(62.5, w.exercises[0].sets[0].weightKg)
    assertEquals(8, w.exercises[0].sets[0].reps)
  }

  @Test fun aTargetMatchesASetHoldingIt() {
    val target = Target(60.0, 8, null, "Same again")
    assertTrue(target.matches(set("1")))
    assertFalse(target.matches(set("1", reps = 5)))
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
    val w = workout(exercise("a", listOf(set("1"), set("2"))))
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
    val w = workout(exercise("a", listOf(set("1")))).complete(SetAt(0, 0), 1000)
    assertEquals(91_000L, w.uncomplete(SetAt(0, 0), 95_000).restEndsAt)
  }

  @Test fun setsAreNumberedAmongAllButWarmUps() {
    val tags = listOf("warmup", "normal", "drop", "failure", "normal")
    val e = exercise("a", tags.mapIndexed { i, tag -> set("$i").copy(tag = tag) })
    assertEquals(listOf("Warm-up", "1/4", "Drop Set", "To Failure", "4/4"), tags.indices.map(e::setLabel))
  }

  @Test fun aTargetIsOfferedOnNormalAndFailureSets() {
    val target = Target(62.5, 8, null, "Add 2.5 kg")
    val e = exercise("a", emptyList()).copy(target = target)
    assertEquals(target, e.tryFor(set("1")))
    assertEquals(target, e.tryFor(set("1").copy(tag = "failure")))
    assertNull(e.tryFor(set("1").copy(tag = "warmup")))
    assertNull(e.tryFor(set("1").copy(tag = "drop")))
    assertNull(e.tryFor(set("1", 5, done = true)))
    assertNull(e.tryFor(set("1").copy(weightKg = 62.5)))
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

  /** `src/db/watch.test.ts` writes this file from what the phone really sends. */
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
    val past = plan.history.single()
    assertEquals(push.id, past.templateId)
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
}
