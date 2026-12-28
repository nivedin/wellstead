# Wellstead

The fastest way to log a workout, and later, the rest of your daily goals.

## Phases

| Phase | Scope |
|---|---|
| **1a** | Workout logging, templates, rest timer, history. On-device only. |
| 1b | Live Activity / lock-screen timer, interval timer, PRs, charts, body weight, weekly schedule, sign-in backup. Specified below. |
| 2+ | Water intake, steps (Apple Health, Health Connect, Samsung). |
| 3 | Paid plans: Wellstead Plus (AI), built and sold in the App Store and on Google Play; Wellstead Coach (trainers), planned. |

This document specifies **1a**, then **phase 2** and **1b** (below), and ends with the plan for **phase 3**.

## 1a features

- Start an empty workout, or start from a template
- Templates in folders; save a finished workout as a template
- Built-in exercise library (text only) plus custom exercises. Weighted pull-ups, chin-ups and dips are their own exercises, logged as weight and reps. Library exercises added later reach existing databases through a migration, unless one by that name, such as an imported one, is already there.
- Set kinds: weight × reps, bodyweight reps (± added weight), duration
- Previous values shown inline on every set
- Set tags: warm-up, drop, failure
- Supersets
- RPE per set
- Notes per exercise and per workout
- Auto rest timer (per-exercise default, ±15s, skip), with a notification when rest ends in the background
- Workout elapsed time
- Workout history: list, detail, edit
- Units: kg by default, switchable to lb

## Stack

- Expo (latest SDK), Expo Router, TypeScript
- Development builds, not Expo Go (1b needs native modules)
- `expo-sqlite` with plain SQL and versioned migrations (`PRAGMA user_version`). The server in `server/` is SQLite too, on Cloudflare.
- Nothing extra for state management: SQLite holds all state, including the workout in progress, so a killed app resumes exactly where it was.
- `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/flash-list`
- `expo-symbols` (SF Symbols) on iOS, Material Symbols on Android
- `expo-haptics`, `expo-notifications` (rest-end alert)
- iOS 17+, Android 10+

## Data model

Every row has a UUID `id`, `created_at`, `updated_at` and `deleted_at` (soft delete), so 1b backup can sync without migrating ids. Weights are stored in kg and converted for display.

```
exercise           id, name, kind (weight_reps | bodyweight_reps | duration),
                   equipment, muscle, rest_seconds, is_custom

template_folder    id, name, position
template           id, folder_id?, name, notes, position
template_exercise  id, template_id, exercise_id, position, superset_id?, rest_seconds?, notes
template_set       id, template_exercise_id, position, tag, weight_kg?, reps?, seconds?

workout            id, template_id?, name, notes, started_at, ended_at?
workout_exercise   id, workout_id, exercise_id, position, superset_id?, rest_seconds?, notes
workout_set        id, workout_exercise_id, position, tag (normal | warmup | drop | failure),
                   weight_kg?, reps?, seconds?, rpe?, completed_at?

water              id, ml, logged_at
protein            id, grams, logged_at, remainder   (what a Yes at night was still short of)
body_weight        id, kg, logged_at
schedule           id, weekday, template_id
setting            key, value          (unit, default_rest_seconds,
                                        water_goal_ml, step_goal, water_reminders,
                                        training_goal, protein_goal, protein_reminder,
                                        workout_reminder, evening_reminder, review_reminder,
                                        interval_work, interval_rest, interval_rounds,
                                        accent, health_connected, name, onboarded)
workout_heart      workout_id, samples (JSON [at, bpm]), created_at
                                       (on this phone only; never synced)
```

`workout_heart` is the exception to the row rules, as `health_change`, `sync_change` and `account` are: it's keyed by its workout, written once, never edited, and it never syncs. A soft delete of its workout removes it.

- **Active workout:** the single `workout` with `ended_at` null.
- **Previous values:** the matching set (same exercise, same tag, same position among sets with that tag) from the most recent finished workout that included the exercise.
- **Superset:** exercises in a workout or template that share a `superset_id`.
- **Rest timer:** stored as an end timestamp, not a countdown. It survives backgrounding, and the notification is scheduled for that timestamp.

## Screens

Tabs: **Today · Workout · Profile**. History is a section of the Workout tab. Tabs keep their own stacks and never slide between each other. iOS uses the native tab bar, which pages run on under. Android's native bar is a fixed 80dp, so it has a compact docked bar instead: 52dp above the gesture area, icon and label, the accent when selected, a hairline on top. Android takes a hidden tab's drawings away, and they're made again once it's back, so there a tab comes in unseen over the one that's left, for about a tenth of a second, until they are (`_layout.android.tsx`).

| Route | Presentation | Content |
|---|---|---|
| `(tabs)/(today)/index` | tab root, `/` | Phase 2: the day's water, steps and workout (see Phase 2) |
| `water` | over the tabs | The day's water, opened from Today (see Phase 2) |
| `steps` | over the tabs | The day's steps, opened from Today (see Phase 2) |
| `weight` | over the tabs | Body weight, opened from Today and Profile (see Phase 1b) |
| `(tabs)/train/index` | tab root | The Workout tab, one scrolling list: one body that stands for the chosen template, the templates' names in a row under it and Start, then Start Empty Workout, with folders, +, Weekly Schedule and Settings at the top; then History |
| History (in `(tabs)/train/index`) | section | Below the templates: finished workouts grouped by month, newest first, each month with its count. A workout is a line of the page, not a card: its name and new bests; date, time and volume; the first exercises with their set counts, then how many more; and at the right a small lifter lit where it trained. A ⋯ on each opens the workout menu |
| `(tabs)/train/history/[id]` | push | A finished workout (see **A finished workout** below). `(tabs)/profile/workout/[id]` and `history/[id]` are the same page opened from the Profile tab and from pages over the tabs |
| `(tabs)/profile/index` | tab root | The Profile tab: every workout so far as one large number, the body that did the last seven days' in front of it with the six main muscles' sets beside it, this week and how many of them are on goal; Lifts, the main lifts' estimated 1RM over four weeks; this year day by day; Body Weight (see Profile) |
| `(tabs)/profile/calendar` | push | A year at a time: its workouts and hours, then its twelve months small, three to a row, Monday first, each with its count. A training day is filled with the accent, a day without one is a small dot, today is ringed and this week's planned days still to come are ringed fainter. Months before the first workout and after this one are faint and can't be picked. ‹ and › go to the years between the first workout and this one, an earlier year opening on its last month with a workout; with one year there are none. Under the year, the chosen month, whose name is in the accent (this one, or the one tapped on Profile): Workouts, Time, Volume and New Bests, each with what it gained on the month before when the month before had workouts and it went up, then the month's workouts newest first, each with its day, time, volume and new bests, opening the workout |
| `exercise/[id]` | push | How-To: one rep on our 3D body (or the body with its muscles lit), the cues, then the exercise's progress; opened in a workout from **How To** in an exercise's ⋯ menu or by tapping its body figure, or from its name in a finished one |
| `exercise-sessions/[id]` | push | Every workout with the exercise, newest first |
| `workout` | modal, swipe down to minimize | Active workout |
| `workout-finish` | over the workout, which closes with it (one-way) | Workout Done: what it came to with the body that did it, records, the week, each exercise's best set against last time, the last eight, heart rate; Share, and what's next in a line |
| `week-complete` | over Workout Done (one-way) | After the workout that finishes the week: its plate goes onto the bar → lands on Today |
| `streak` | push | The bar, the count, the next step with Start, this week's workouts and the plates earned |
| `workout-body` | full-screen modal | Sets per Muscle: the finished workout's muscles on the 3D body, to turn and pick from |
| `exercise-picker` | modal | Search + multi-select, numbered in the order they're chosen; used by workout and template editor |
| `template/[id]` | modal, ✕ and Save | Create/edit template |
| `interval` | modal | Interval Timer: Work, Rest and Rounds as three large numbers, each opening its ruler, then Start. While it runs: which round, the time left as large as it goes, Work or Rest, and a mark for each round, over Pause and a ✕ that asks before ending it. Then the rounds done and the time in all |
| `onboarding` | one-way door | First run: what the app is, then the questions its first plan and goals come from (see Phase 1b) |
| `protein` | full-screen modal | The day's protein: how far it's got, and a dial to log more; also its goal, the question at night and when it's asked (see Phase 2) |
| `settings` | modal | Name, units, workout view, default rest, training goal, protein, water and step goals, protein question, water reminders, import, export |

While a workout is active and minimized, the Start Empty Workout pill shows its name and elapsed time instead; tapping it reopens the workout.

### A finished workout

Its name, date, and start and end times, then one large number: the volume, or the minutes for a workout without weights. The body stands in front of it, lit where it trained and turned to the side that did the most, with the minutes, sets and records at its feet.

- **Heart Rate**, when a watch measured the workout: Average and Max over every reading within its times, and a line of them from its start, broken wherever readings are more than a minute apart; shown only with at least two readings in a row a minute or less apart.
- **The workout as a line**, from its start to its end: each exercise's stretch with a mark for every set, in the accent for one that set a record. A superset's exercises have a line each. A finger along it, or along the heart's, reads the sets: the set takes the large number's place, the exercise the name's, and the body turns to what that trains. Nothing is drawn for sets that were all checked at once, as an import's are, and a set added after the finish has no time of its own.
- **The exercises**, on the page itself: a lifter doing it, its name (which opens the exercise) and equipment, when it ran and for how long, its note, then a line a set with its weight, reps and RPE: **W** warm-ups, **D** drop sets, **F** failure, and **PR** on the set that set a record. A superset's have A1 and A2 before their names.
- **Muscles**: each main muscle's share of the working sets, all of them.
- **•••** and the one on each workout in History open the workout menu: Share Workout, Save as Template, Copy Workout (starts it again with the same sets, unchecked; hidden while a workout is in progress), Edit Workout, Delete Workout.

### Active workout

**Starting.** A workout that's started with a set to do counts three seconds down first, over its page (`src/components/start/`): the page's own number says 3, 2, 1 as someone takes a bar from the floor to overhead, over the first exercise's name and its first set. Then the number is the first set's own, and the page is there. **Warm Up** adds warm-up sets for it, worked out from its weight, and starts with those; **Skip**, or a touch anywhere, starts at once; the way out at the top deletes the workout. With nothing to warm up with, such as a first set of push-ups, there's only Skip. An empty workout doesn't count.

**The floating bar.** While a workout is in progress, a pill in the page's own black or white, with its name, its clock and Resume, floats above the tab bar on every tab and on pages pushed from them; a line along its foot is as long as the share of the sets done. It shows once the workout page is left or minimised, not on the page itself, which has its own clock; tapping it opens the workout. While rest runs it holds the rest's controls, which pages opened over the workout show at their bottom too, so rest can be adjusted or skipped from anywhere, and tapping its time on a tab opens the workout; the workout page has the rest at its own foot. Rest ends with one success pulse whichever screen is showing. Pages add room at their end so it never covers their last row. On Today and Workout it steps aside while the first screen shows the workout in progress, and only a rest's controls stay.

**The page.** The header holds the chevron, the workout's name (editable in place), the microphone when Voice Logging is on, a rest timer button and Finish. Pinned below it are the Time, Volume and Sets strip, with the body standing small at its end and what the whole workout trains lit, and a mark for every set, an exercise's together: the done ones in full light, the one to do in the accent. With a watch measuring, **Heart** takes the body's place: the newest reading beside a heart that beats as fast, over a line of the last two minutes. It's there only while a watch's message came in the last 15 seconds. Volume counts finished sets by the same rule as History. Exercises sit directly on the page, not in cards: a large name with its equipment smaller after it, its lifter at work beside it (a tap opens How To) and ⋯. The one whose turn it is stands in full light and the others back from it. Under the name are small pills: the time it has taken so far by the same rule as History (from its first checked set, which counts from the start; a superset's exercises share theirs; never under a minute), Rest and Note. Tapping the time opens, under the pills, when the exercise ran and the workout so far as a hairline with its stretch in the accent, as History shows it, and tapping it again closes it. Then the sets and Add Set. Sets start filled in, so a set's kg and reps always begin as its Previous: a template's set takes last time's values where last time had a matching set, matched by tag and position, and keeps its own past those. An empty value takes the matching set's value last time or, past the sets there were last time, the set above's. That holds for a template's sets, an exercise added mid-workout and Add Set, which copies the set above first. The watch starts a template from the same values. A bodyweight exercise has no weight field unless it's machine-assisted or a set already carries added weight. A machine-assisted one's column reads `−KG`: the number typed is the help taken off, stored negative and shown with a minus everywhere (`−20 × 8`), on the watch too. A workout with no exercises yet shows, between Notes and Discard, the body with nothing lit and the three exercises the picker would recommend first as pills that each add theirs in one tap, and its main button is Add Exercises; once there are any, that's below them. The name saves as it's typed; left empty, the last name returns.

**Two views.** **Workout View** in Settings is Table (the default) or One at a Time, and syncs. **Show One at a Time** in an exercise's ⋯ and **Show as Table** in One at a Time's switch it mid-workout and change the same setting. A finished workout is always the Table. Both views keep which set is next in one place (`setNow` in `src/lib/one/now.ts`): the first unchecked set of the exercise in focus (`src/lib/workout-focus.ts`), a superset going round its exercises. In both, quick taps each go on from the one before, so no figure or step is lost. When a rest runs out the buttons at the foot change by themselves, and for 0.3 seconds they ignore a tap: one that was on its way to Skip Rest never logs a set, and a run of −15 never goes on to the reps.

**The Table** (`src/components/table/`) shows everything above at once, with what the set to do needs at the foot, to the standard in `DESIGN.md`:

- **The rows** are plain text on the stage: done sets in full light with a tick, the next one in a pool of light with its ring bright, the rest dim. A tap on a number types it, on last time's takes it, on the set's own number opens its menu, and on its check logs it exactly as the main button does. The table moves only when the next set isn't in sight. An exercise that's just reached is brought up from its name, and wherever the table stops by itself no line is cut in half.
- **− and +** beside the button change that set's reps, or its time to hold for, and while the keys are up the number that's typed. They say by how much and of what: `+1 rep`, `+2.5 kg`. The weight goes by the equipment's own jump.
- **The line over the button** says what to try (`Try 77.5 × 9`, `One more rep`), which a tap puts in, or once the set's weight has been typed what goes on each side of the bar.
- **Typing** brings the keys up over the button, which stays where it is with − and +. The number typed stands in a field with a ring in the accent, the one box in the table: with nothing being typed there's none. It's picked out at first, as the first figure takes its place, and from then on has a caret after it. The sets it carries down to follow once the keys leave it. Over the keys are Hide Keypad, the time left of a rest that's running, what goes on each side, and **Next**. The order is left to right, then down (`src/lib/table/typing.ts`): from the kg to the reps, where Next becomes **Next Set**, and it goes after the last number. The button logs only the set that's next in its exercise. In one that's done, or one after a set that's still to do, it's **Done** and puts the keys away.
- **Log Set 3 of 4** logs it, and with nothing to log opens the keys on the first number that's missing. The tick draws itself in the row, the lifter does a rep and the light goes to the next set. The rest is the time left, large, on a line in the accent that runs down, over **Skip Rest** between −15 and +15. If the next set's plates are others, the line over the button says them. The last set of the workout starts no rest, and a superset goes round its exercises with the name of whose turn it is always in sight.
- **Scrolling away** from the set to do takes − and + away, and the button says all of it: `Log Set 3  80 kg × 8` under the exercise's name. A rest stays as it is.
- **Timed sets** have **Start Set 1 of 2**, with the keys up too, then **Stop and Log**: the time counts up as large as a rest's, on a line that fills towards the time to hold for, with that under it. − and + change it before it starts.
- **After the last set** the button is **Finish Workout**, and the strip has the totals.
- **A finished workout** has nothing at the foot until a number in it is tapped, which brings up the keys and **Done**.
- **Reduce Motion:** nothing slides or gives, and what changes fades where it is.

**One at a Time** (`src/components/one/`, full screen, no sheet) shows one set, seen from beside the bar, to the standard in `DESIGN.md`:

- **The stage.** The weight or time stands between the two ends of the bar, the lifter behind it with the muscles the exercise trains lit. The plates are the set's own, in kg or lb. Every exercise with a How-To clip has a scene of its own: the lifter partway into it, with its equipment. Bench Press, Bent-Over Row and Plank are pictures rendered in Blender, in `assets/one/`; the other 65 are drawn on the phone to match, from the How-To page's body. An exercise without a clip shows the body standing, from the side that sees its main muscle, and so does a phone that can't draw them. The picture moves down a little where the number couldn't be read over it. The accent is put in as pictures are shown.
- **Log Set 3 of 4** logs it. The bar goes down and comes up, then glows, and is the rest timer: the time is the big number, with −15, +15 and **Skip Rest**. Above it, `Logged 80 kg × 8`, a PR badge for a record, and **Edit**, which opens Sets on that set. The last set of the workout starts no rest. A set with no rest after it (inside a superset, or an exercise at 0 s) goes straight to the next, and the button names a superset's other exercise: **Log, Then Bent-Over Row**.
- **Changing a set.** − and + beside the reps change the reps. Tapping the weight comes in close on the bar, where they change the weight by the equipment's own jump and the plates slide on and off; it goes back 2.8 s after the last change (6 s if there was none). A sideways drag across the weight does the same. Tapping the reps, or the weight again, types it, with what's on each side over the keys. A change shows at once, saves when it's left alone, and carries down as in the Table.
- **The line under the name** has last time's set and the gain over it, or with no gain what to try (`Try 80 × 8`), which a tap puts in.
- **Timed sets** have **Start**, then **Stop and Log**; − and + change the time to hold for, and a tap on the time types it.
- **Tapping the name** opens **Sets**: the exercise's sets, one at a time open to change or delete (with Undo), and Add Set. A logged one's checkmark takes it back. The ••• menu has How To, Sets, Exercises, Superset With or Remove From Superset, Replace Exercise, Show as Table and Finish Workout. Exercises goes to any of them and adds more. During rest before another exercise the name reads `Next: Plank`.
- **With no exercises** the body stands unlit over the three suggestions, the button is **Add Exercises**, and the menu ends in Discard Workout.
- **After the last set** the body stands with everything the workout trained lit, the weight lifted (the minutes, where none was) as its number and last time's under the name, and the button is **Finish Workout**.
- **Voice Logging**, when it's on, has its microphone left of •••. A watch measuring heart rate shows it during rest.
- Tags, RPE, notes and an exercise's own rest time are changed in the Table.
- **Reduce Motion:** scenes fade, and nothing moves or breathes.

- Per exercise: name (menu: superset, replace, remove), then a set table:
  `Set · Previous · kg · Reps · ✓` (duration exercises show `Time` instead of `kg · Reps`)
- **Replace Exercise** keeps the sets and their tags and starts their values from the new exercise's last time. Checks, RPE and the exercise's own rest time go, so it asks first when sets are logged. **Remove Exercise** asks first when a set is checked. **Superset With** joins the partner's whole superset, and a superset left with one exercise dissolves.
- Checking a set with no reps or time opens the keypad instead, on the first number it has none of.
- The set number is tappable to tag the set (W / D / F). RPE goes in the set's menu and shows as a chip on the row.
- Checking a set starts the rest timer. Away from the workout page, on the tabs and on pages opened over it, a bar pinned at the bottom shows −15 · time · +15 · Skip. Water, Steps and Body Weight, whose own button is there, have the time in the accent at the top right instead, and a tap on it goes to the workout.
- **Setting a rest:** every rest time is set on a ruler in a sheet: the header's rest timer button (**Start**, at least 0:05), an exercise's Rest chip, Rest Timer in the template editor and on an exercise's page, Default Rest Timer in Settings, and the Interval Timer's Work and Rest (**Done**); its Rounds too. The time stands large over it, **Off** at zero. A finger moves the ruler under its mark, a line for each 5 seconds and a longer one for each 30, and a flick carries it on. It stops at Off and at 5:00. Under it are the usual times as words, Off, 1:00, 1:30, 2:00 and 3:00 (the Interval Timer has its own): a tap goes there, and nothing is set until the button. Each step is a selection tick under the finger. Where a rest follows another (an exercise's own follows the default, a workout's or template's follows the exercise's) and one is set, **Use Default (1:30)** under Done goes back to following. A screen reader gets an adjustable control that moves 15 seconds a step.
- Finishing with unchecked sets asks via an action sheet: discard them or keep logging.
- **Editing a finished workout:** there's no check column, since it holds only done sets, and a set or exercise added to it is already done. Tapping Time opens **Duration**, hour and minute wheels, for a workout left running.

## Look

The standard every screen is held to is `DESIGN.md`, and all but the Plus page have been brought up to it. This section is what they share besides, and that page's own shapes.

- Follows the system light/dark setting. One neutral grey family, plus one accent color.
- Accent: burgundy.
  - Light: `#8C1D40` (8.9:1 on white; white text on it passes)
  - Dark: `#E0607E` for text and icons (6.1:1 on black). Filled buttons stay `#8C1D40` with white text.
- Platform type ramp, tabular numerals for every number, continuous corners.
- On the Plus page buttons are pills, groups 12, inputs 8. In dark mode raised surfaces get lighter: rows and inputs set into a card use the `inset` colour. The gradient's pale low light takes on its right light's hue, dimmed, so it doesn't turn to grey haze against black.

## 1a polish

Decided before phase 1b, to make 1a's UI best in class. Phase 1b waits until this is done.

### Look and controls

- **Fully custom UI on both platforms.** Menus, pickers and confirmations are our own. `@expo/ui` and `Alert` go. What the system draws for us, the widgets and the workout on the lock screen, is native: SwiftUI on iPhone, RemoteViews and a notification on Android. System font (SF / Roboto).
- **One bottom sheet for every picker and confirmation**, built on Reanimated + Gesture Handler (no sheet library). A ••• opens its menu beside itself instead (`src/components/table/popover.tsx`).
  - Grabber at the top. A title only when it helps (an exercise's name, "Muscle").
  - Rows: icon, then label. Pickers have a check on the selected item.
  - Destructive rows come last.
  - No Cancel row: swipe down, tap outside or press Android back to close. At most ~70% of the screen, then it scrolls.
  - **Confirmations** are the same sheet: the question, large, one full-width button, then a plain Cancel.
- **Red is for what takes something away:** red text in a menu, and the one red button where it's confirmed. Every other main button is white on dark and ink on light, never the accent.
- **Undo:** a row swiped away (a set, a drink, a weight) goes at once, and a quiet **Undo** pill, the same on every page (`src/components/undo.tsx`), stands over the foot for five seconds to bring it back; it stays until used while a screen reader is on. Deletes chosen from a menu ask in a confirmation instead.
- **Text size:** follows the system setting. During a workout everything caps at 1.3×, and the numbers in the Table's rows and strip a little sooner. Text drawn inside a ring, on a chart's axis or on the One at a Time stage stays its size, and so does a rest's large time in the Table.
- **Touch:** every control takes a touch 44pt high, the small ones in headers and rows too, without looking any bigger. On Android a touch stops at the parent's edge, so those are real boxes or padding, not hit slop (`src/components/tap-target.ts`).
- **Screen readers:** icon buttons are named, ⋯ is "Options", a set's check reads "Set 2, 60 kg × 8", and a swiped row has a Delete action. With one on, an exercise's menu gains Move Up and Move Down, since a drag isn't available.

### Logging

- **Custom keypad** for every weight, reps and time field, in the workout and the template editor.
  - Main grid: 0–9, decimal point, backspace. The keys are large and have no boxes, over the main button.
  - Hide and Next are over the keys in the Table and the template editor, with − and + beside the main button; in One at a Time they're beside the main button.
  - − / + change weight by the equipment's own jump, reps by 1, time by 5 s, landing on the next multiple: 137.8 lb goes to 140.
  - Next moves weight → reps → the next set's weight. It never checks a set. In the Table it says **Next Set** where it leaves one.
  - Time fills from the right: typing 1 3 0 gives 1:30.
  - RPE stays in the set menu.
- **Plates:** while a barbell's weight is being changed, one line says what goes on each side of a 20 kg (45 lb) bar: `25 + 5 each side`. An empty field is read as last time's weight, the one it shows in grey. Plates are 25, 20, 15, 10, 5, 2.5 and 1.25 kg, or 45, 35, 25, 10, 5 and 2.5 lb. Nothing shows under the bar's own weight, for a weight those plates can't make, or for EZ, trap, hex and Smith bars, whose own weight isn't known. At the bar's weight the workout says `Empty bar`.
- **Warm-up sets:** an exercise's menu has **Add Warm-up Sets** when it's logged as weight and reps, its first working set has a weight, typed or from last time, and it has no warm-ups yet. Three go in before it, at 50% × 8, 70% × 5 and 85% × 3 of that weight, each on a weight the equipment allows and never under the bar. One that would repeat another or reach the working weight is left out.
- **Unit per exercise:** an exercise's menu has **Unit**: Default, kg or lb, for the one machine marked in the other unit. It's kept on the exercise (`exercise.unit`), so it holds in every workout and template, in History, on the exercise's page and on the watch. Weights are still stored in kg, and totals such as Volume stay in the app's unit.
- **Stopwatch:** a timed set that isn't done has a play button beside its time. It counts up in the field, and large at the foot of the workout, from zero, gives the success pulse and double beep on reaching the time the set had, and keeps going. Stop, or the set's check, fills in the time and checks the set, which starts the rest; stopped within a second, nothing is logged. With the app in the background a notification marks the time reached, and the screen stays on while it counts. It runs from its start time, so it survives leaving the page; only one runs at a time. The watch has the same on a timed set's page.
- **Voice Logging:** free, and off until **Voice Logging** is turned on in Settings, a switch shown only on a phone that can hear offline: an iPhone on iOS 26 or later (Apple's SpeechAnalyzer, `modules/voice-log`, which needs only the microphone), or Android 13 or later with Android System Intelligence (Google's offline recognizer, through `expo-speech-recognition`, which shows its own dialog for the 62 MB English model). Turning it on asks for the microphone and gets the model; refused for good, it says to allow the microphone in Settings. It's this phone's own setting and doesn't sync. The microphone is open only while a workout is running, on any page of the app, and only with the app in front: it closes when the app goes behind or the phone locks, and opens again when the app comes back. It closes when the workout ends; nothing heard leaves the phone or is kept. The header shows a microphone with a spark beside the rest timer button; a tap pauses it for the rest of that workout (a microphone struck through) and another starts it again. A long press on the microphone opens Voice Commands, a sheet listing what can be said under Sets, Exercises and Rest & Workout. With nothing ticked or said for 20 minutes it pauses itself, and a set ticked by hand wakes it; a call or Siri that takes the microphone for good shows it paused until tapped. To answer quickly it acts on recognition's early guess (`src/lib/voice-hearing.ts`): "Skip", "Next exercise", "Remove set" and "Just log" at once, a set once it has its weight and reps (or time) and either holds still for 0.25 s or the microphone goes quiet, whichever is first; the final text then leaves it, or takes it back and does what it says. When speech ends is told from the microphone's loudness over the room (`src/lib/voice-quiet.ts`), and on iPhone recognition is then made to finish what it heard rather than wait to be sure. Recognition finalises a phrase in pieces where one pauses, "Log." then "10 kg 6.", and the pieces are read together. "Log" alone and "Add" with a name wait 0.8 s for more; "Undo" and "Finish workout" wait for the final text. Test builds show what was heard and how long after speech the command was done. Everything a hand does on the page can be said, each starting with its word so talk nearby isn't taken for one (`src/lib/voice-command.ts`, done in `src/lib/voice-actions.ts`):
  - **"Log 80 kilos for 8"** fills the exercise's next unchecked set and checks it as a tap does, which starts the rest; past its last set it adds one, as Add Set does. What isn't said takes last time's, and a set still without reps or time is filled but left unchecked. **"Just log"** (or "Log it") checks the next set as it stands. "Log 12 reps", "Log 45 seconds" for a timed exercise, "one twenty five for ten", "185 pounds" and "at RPE 8" all work; a weight is in the unit said, or the exercise's own.
  - Voice stays on the exercise checked last, adding sets, until **"Next exercise"**; before any set is checked it starts with the first that has one to do. A superset goes round its exercises.
  - **"Add 90 kg"**, **"Add a set"**: a set more for that exercise, not checked. **"Add bench press"** adds the exercise whose name holds each word said (the one logged most where several do) and voice moves to it.
  - **"Change to 7 reps"**, **"Make it 85"**, **"RPE 8"**: the set checked last. **"Remove set"**: the exercise's last set.
  - **"Skip rest"**, **"Rest 2 minutes"** (a rest that long, as the header's button starts), **"Undo"** (as the pill's Undo), and **"Finish workout"** (as Finish, opening the workout from any page, and always asking first: a mishearing mustn't end a workout).
  The success pulse marks each, and a command that can't be done (no exercise of that name, nothing after the last exercise) gives the error pulse instead. On another page, where the Undo pill can't be seen, it's said back aloud and short ("85 by 8", "Added Bench Press, Barbell", "Rest skipped"), with the microphone shut while it speaks. A spoken "Undo" takes back the last command for 30 seconds, the pill long gone. Test builds (`EXPO_PUBLIC_VOICE_DEBUG=1`) show what's heard at the top of the screen. The Undo pill says what was done, `85 kg × 8 | Undo`, `Added Bench Press (Barbell) | Undo`, `Rest Skipped | Undo`; Undo takes all of it back, the set added, its check and the rest included. Anything else is ignored without a word. The parser (`src/lib/voice-command.ts`) mends what recognition gets wrong the same way each time, such as "for" heard as a 4 ("80 kilos 48"), pounds as "£185", and "log" heard as "lot" or "love" in noise, which counts only when a set follows. Picked on 2026-12-14 from 216 made-up recordings, six voices in gym noise: Apple's SpeechAnalyzer got 93% of sets right in quiet, 88% in gym noise and 54% in noise as loud as the voice; Google's offline recognizer 86%, 56% and 11%; Moonshine's 142 MB model 76%, 63% and 28%, so it isn't used.
- **With the keypad open:** the page scrolls so the field you're editing stays visible. The field gets an accent outline, in the Table and in the template editor; in One at a Time it's the large number itself. Tapping outside, pressing hide or Android back closes the keypad.
- **Swipe a set row left to delete it**, in the workout and the template editor.
- **Reorder:** long-press an exercise's name row. You feel a haptic, every card collapses to its name, you drag, and on release the cards expand again. This replaces Move Up/Down.
- **Exercise picker:** a Recommended section at the top, then Recent (exercises you've logged, newest first, ~8), plus Muscle and Equipment filters under search. Recommended shows five exercises for what's already in the workout or template. Its splits (push, pull, legs, abs) decide the muscles, and the muscles it has least of take turns: first with the exercises you do most from the last twelve weeks, then with the library's, compound lifts first. A leg day with Leg Press suggests hamstrings, adductors, calves and glutes before more quads. An empty workout gets the split whose rested muscles are furthest behind this week. Replacing an exercise suggests others for its muscle. A search or filter keeps the recommended matches first, then **Other Matches**. A search with no exercise of exactly that name ends with **Create “name”**, which opens New Exercise filled in from the search and filters; saving it adds it straight away, with anything already chosen. The + does the same with an empty name. A search matches every word in any order, ignoring hyphens and brackets, and exercises already in the workout or template are marked **Added**. New Exercise is its name over the body, which turns to the muscle it's for as that's chosen, then Muscle, Equipment and Type; Type follows Equipment until it's chosen. The button at the picker's foot counts what's chosen, **Add 3 Exercises**.
- **Workout tab:**
  - **One body for them all** (`src/components/tabs/workout-picker.tsx`): it's lit where the chosen template trains, turns to it, and is seen closer up there, from the hips down for legs. The templates' names run in a row under it, in the user's own order, the chosen one in the middle; then its first exercises, how many it has, how long it took and when it was last done, and the button, **Start Push Day**. A swipe along the body goes to the next one, one along the names goes as far as the finger does, and a tap on a name goes to it. It opens on the template Today has for today. The body or the chosen name, tapped, opens the template's sheet, as the round button beside Start does. Last in the row is **New Template**, unlit, whose button makes one; with no templates it's the only one. The same one stays chosen while others come and go, and a new template is chosen once it's made. While a workout runs the button is **Resume** with its name and clock, as only one runs at a time.
  - **All Workouts**, the three lines at the top right once there are two, lists them by name in a sheet, each with how much it is and when it was last done and the chosen one ticked, ending in **New Template**. One that's tapped is chosen.
  - **Folders**, once there's one, stand over the body as words: **All**, then each folder, switching at once. The chosen one has a ⋯ and, tapped again, Rename and Delete Folder.
  - **Start Empty Workout** is a line of text under the buttons. During a workout it goes.
  - **+** opens New Template, Build My Program, Paste a Program, New Folder, Reorder Templates (once there are two) and Interval Timer.
  - **Template sheet:** its exercises, each with someone doing it, its equipment and the sets a workout would start with, last time's values first, or "3 sets" where there are no values yet. Edit, Start and **Duplicate** stay below the list as it scrolls. Duplicate makes a copy named "Push Day 2", next to the original, and opens it in the editor.
  - **Reorder Templates** lists the templates in the folder showing, each dragged by its handle as exercises are.
  - **Pictures:** the body is the one on Profile's turntable, drawn live and only while it moves (`src/components/tabs/turntable.tsx`). The lifters beside exercises are drawn once on the phone from the renders in `assets/table` and `assets/tabs`, in the chosen accent, and kept as files (`src/components/tabs/prints.ts`). Static gradients and shadows use React Native's own `backgroundImage` and `boxShadow`.

### After Finish

One full screen, or two when the workout finishes the week, the second in place of the first, in the page's own light or dark. **Done**, or Android back, goes on, and lands on Today.

**Workout Done** (`workout-finish`), as it scrolls, with a success haptic:

- **The workout:** a check with "Workout 97", the date, the name with its top three muscles, and what was lifted as one large number that counts up once (reps for a workout without weights, minutes for a timed one), with its change on the last one from the same template, or of the same name without one. The body comes round to face you in front of it with every muscle it trained lit, and at its feet are minutes, sets and, with any, "2 new records". "Your strongest Pull B yet" follows when it beat every earlier one. Tapping the body opens Sets per Muscle.
- **This Week:** "3 of 4 workouts" and the seven days as on Today, this workout's lit.
- **Exercises:** each with its best set, how many sets, and the change on that exercise's last time ("+2.5 kg", "+2 reps", "First time"). A new best has **PR**, and is told against the best it beat instead: "+2.5 kg · was 80 kg × 8".
- **Last 8:** the same workout's last times as bars, this one in the accent, from the second on.
- **Heart Rate**, when there's a line to draw: as on the finished workout's page, read by a finger.
- **Below it, always there:** what's next in one grey line ("Tomorrow · Push A", "Rest tomorrow · Push A on Saturday", or "Up Next · Push A" for the recommendation without a plan; none without either), then **Share**, a round button (see the share screen), and **Done**.

**Week Complete** (`week-complete`), only after the workout that finishes the week: the last part of the week's plate slides onto the bar with a heavy haptic, the plate is whole, and the count goes up. With Reduce Motion it's there already.

**Sets per Muscle** (`workout-body`) is the 3D body with the workout's muscles lit by sets: dragged round, or turned by Front and Back, which follow it as it turns. Each muscle's sets stand beside it, near its height on the body, the ones on the far side fainter. Tapping one, or the muscle itself, picks it: the rest dim and it turns to face you. Tapping it again lets go.

### Motion and haptics

- **Motion:**
  - Sets and exercises animate as they're added or removed.
  - Logging a set draws its tick in the row and moves the light to the next one.
  - Buttons and chips sink under the finger on a short timed curve, with no bounce, and a row on a tab dims.
  - Chips fade between selected and not.
  - On Android, modal pages rise and fade in from the bottom, the workout slides up from the bottom and tucks back down when minimized, and pages inside a tab slide in from the right. iOS keeps its native sheet and push.
  - The rest bar and the floating workout bar fade in and out, and the rest line runs down continuously.
  - Nothing decorative. Under Reduce Motion nothing moves and changes happen at once, with two exceptions: what comes and goes still fades, where it is (`src/lib/motion.ts`), and the rest line still runs, as it reports time left.
  - Clocks, countdown digits, tab switches and keypad keys don't animate: they happen too often.
- **Haptics:**

| When | Feel |
|---|---|
| Check a set | medium tap |
| Uncheck a set | light tap |
| Keypad key, − / + | light tick |
| Long-press picks up an exercise | medium tap |
| Dragged card passes another | light tick |
| Drop | light tap |
| Rest timer ends | success pulse, and a double beep when the app is open (the notification sounds in the background) |
| Workout finished | success pulse |
| The week's plate lands on the bar | heavy tap |
| Confirm a destructive action | warning buzz |
| Opening sheets, scrolling, navigating | nothing |

### Icon and splash

The icon is an upright W of four glass slabs on burgundy, lit by a coral light welling up from under it: down-strokes warm white, up-strokes crimson, each slab laid over the last by half its width. Down, up, down, up, two reps: it stands steady (stead) as the light rises (well). The slabs are cut level at both ends with a 1 in 4 slope; the middle peak is three quarters of the height. On iPhone it's Liquid Glass (`assets/expo.icon`, an Icon Composer file). Android has the same glass drawn flat over the same light, and the flat W for themed icons; the watches have a flat render of its watch version, drawn for their circle. The flat mark (`assets/brand/`, `src/components/brand-mark.tsx`) is the W in one colour, each slab cut back where the next passes over it, in two cuts: the main one from 24 pixels tall, and under that the small one, whose wider cuts stay open. Beside the name it's as tall as the capitals. The splash shows the flat W in white, 128 pt wide, centered on burgundy in both modes, with no app name.

### Progress and import

**Exercise screen (How-To).** One page, top to bottom: its name, what it's done with and the muscles it works, the main one in the accent, then the rep. Its ••• has Rest Timer and Unit, and for a custom exercise **Edit Exercise**, **Merge Into…** and **Delete Exercise**. The rest bar shows here during rest. The name moves into the bar once its heading scrolls under it.

- **The rep.** Exercises with a clip show one rep on our body, looping at the lift's tempo (about two seconds down, one up), with the muscles it works lit (main ones full, helpers lighter). A finger drawn sideways across it turns the lift round, with a flick's momentum, while the rep plays; 3/4, Side and Top (Front for standing lifts) glide the camera back to set views, none of them marked once it's turned by hand. Every turn frames the whole rep and its equipment clear of the edges and the controls. Pause; ½× speed. The equipment is drawn to real sizes in quiet graphite that sits behind the body in either theme, and machines move with it: a cable's weight stack rises as the cable pays out, a leg press's sled rides its rails, a leg extension's or leg curl's arm swings about the knee with its stack, and a Smith bar runs straight on its rails. It draws at most 30 frames a second while only the rep plays, 60 while the camera turns or glides, and stops when paused, scrolled off, behind another page or with the app in the background. With Reduce Motion the start and end of the rep fade into each other instead. Exercises without a clip show the turnable body with their muscles lit, or all of it for one that's for the whole body; cardio has none. An exercise that's timed and held doesn't play.
- **The cues**, three and numbered, for every exercise with a clip: the one the rep is at is lit as it plays. A custom exercise has none.
- **Progress.** One measure at a time, chosen from words: Est. 1RM, Heaviest, Volume (weight exercises); Most Reps, Total Reps (bodyweight); Longest, Total Time (timed). The headline is the best in the window with its change on the window before (or since the window's first workout when there's none before); a rise is in the accent, a drop in grey, never red. A line through every workout, the latest a dot; a finger along it reads one, its value and date in the headline, and a tap on it opens that workout. 1M, 6M (default, or 1Y with nothing in it) and 1Y below. An exercise not done for a year has no Progress.
- **Bests.** The bests of all time with their dates, two to a line, each opening its workout: Est. 1RM, Heaviest, Biggest Set (weight × reps), Most Volume; Most Reps, Total Reps, Most Added for bodyweight; Longest Hold, Most Time for timed. **New** marks one set in the last 7 days that beat every session before it (never on a first session).
- **Body Weight Ratio** (weight exercises with a weigh-in): best Est. 1RM ÷ latest body weight, as a bar to 2× (further when beaten), marked with the first month's ratio (that month's best against the nearest weigh-in) and "from 0.95× in July".
- **Rep Records** (weight exercises): the heaviest weight for at least 1, 3, 5, 8, 10 and 12 reps, as bars against the heaviest, a new one's in the accent.
- **History.** The last four workouts, each a line of its working sets ("82.5 kg × 6, 5 · 80 kg × 6"), with **PR** where the workout set a record; **All Sessions** opens the full list.
- **All Time.** Sessions, Sets, Reps (Time for timed), Volume, First and Per Week.

67 exercises have a clip, from 61 clips: barbell and dumbbell lifts, push-ups, pull-ups, dips, cable work and the common machines (leg press, leg extension, lying leg curl, Smith squat). A weighted version, or a machine version, of a movement shares its clip. Each clip is pose code (`src/lib/motion/library/`, one file per family; `pose.ts` says what a pose can say) that the app solves into the whole body every frame; nothing is baked. A barbell or dumbbell the arms can't reach comes to the hands, as one hangs from straight arms; a pull-up bar or dip bars stay put. Cables are drawn live from their pulleys, and a machine's pad follows the feet.

A custom exercise's ⋯ also has **Merge Into…**, for one made twice or imported under another name: pick the exercise to keep from those logged the same way (weight and reps, bodyweight or time), confirm "Merge into Bench Press (Barbell)?", and every workout and template that used this one uses that one instead. This one is deleted.

**Live PR.** During a workout, the best completed set that beats every earlier workout shows a PR pill under its set number.

**Import** (Settings → Import Workouts). Picking a file opens the `import` modal, and nothing is written until Import is tapped.

- Hevy, Strong, FitNotes, Fitbod, Lyfta, StrongLifts and GymRun exports are recognised by their header row and read with their own rules. Any other CSV goes to Match Columns, where its columns are guessed and can be changed; dates that could be day-first or month-first ask which.
- JEFIT and Alpha Progression exports aren't tables, so they get a named "can't read" screen rather than column matching.
- Review shows the workouts, sets, exercises and volume about to be imported, then each workout by month, which can be opened and unticked. Exercises not in the library are matched or created there. A file that doesn't name its unit asks for one.
- Workouts already logged, by name and start minute, are shown and left out. Rows that can't be read are counted.
- Other apps write the help a machine gives as a plain number, so a weight imported onto a machine-assisted bodyweight exercise is stored as weight taken off.
- Import writes in one transaction with a progress ring; back is blocked while it runs, and a failure writes nothing.

Imported workouts go to History; View History after an import scrolls the Workout tab to it. Templates aren't imported.

**Export** (Settings → Export CSV) writes every finished workout in Hevy's layout, weights in kg, and opens the share sheet. The row reads "Exporting…" while it works and says so if it couldn't. A name or note a spreadsheet would run as a formula is written with an apostrophe before it, which import takes off again.

### Build order

Each step ends with tests, typecheck and lint passing, its flows checked on the emulator in light and dark mode, and a commit.

1. Switch to the Android development build (`npx expo run:android`), replacing Expo Go.
2. The sheet and confirmations, replacing `@expo/ui` menus and `Alert`.
3. The Workout tab: grainy gradient hero and templates.
4. Progress and import: the exercise screen's chart and records, live PR, Hevy/Strong import, CSV export. The Exercises tab goes; exercises open from workouts. Long-press reorder of exercises, in the workout and the template editor.
5. The custom keypad.
6. Swipe to delete sets.
7. Exercise picker: Recent section and filters.
8. Finish screen (with the PR count), then the icon and splash.
9. A motion and haptics pass across the app.
10. A light/dark sweep of every screen.

## Phase 2: water and steps

The day's goals on one tab: water you log, steps your watch counts, and whether you trained.

### Today tab

First in the tab bar, and the workout comes first: the first screen says what the day holds and has the one thing to do about it. At its top are a greeting by time of day (Good morning before 12:00, Good afternoon before 17:00, Good evening otherwise) with the name, and the date.

- **The first screen** (`src/components/tabs/today-hero.tsx`, worked out in `src/lib/use-today.ts`): a lifter with the workout's muscles lit holds a bar overhead, and the workout's name stands on it. Under the greeting is a line on why; under the picture two lines and one button. It's in one of six states (`todayState`), the first that applies:
  - **In Progress**, while a workout runs: its clock stands on the bar, which is hot from its left end as far as the share of the sets done. Under it are the set to do with its values, which set that is and sets done of all; the button is **Resume**. The floating bar steps aside while it's in view.
  - **Your First Workout**, before any is finished: as Up Next, with nothing on the bar yet, and **Start**.
  - **Done Today**: what was lifted (minutes, for a workout without weights) stands large behind whoever did it, the bar put down; then its time and sets, the best set it beat with **PR**, and **View Summary**, which opens the workout.
  - **Welcome Back**, more than 7 days after the last workout: as Up Next, little on the bar and loads about 10% lighter ("Lighter loads to ease back in"), with **Start**.
  - **Rest Day**, when the plan rests today: the bar hung up in cold light, "Rest Day" on it and someone sitting under it, lit where they're still recovering; the next planned workout, its day and what it trains; and **Train Anyway**, which starts it.
  - **Up Next**: the workout due (see Weekly schedule and Recommendations), why ("Back 3 of 12 sets this week"), today's target on its first lift with what it asks beyond last time ("130 kg × 8", "+3 reps"), how many exercises and how long it took last time, and **Start**.

  The arrows beside Start open **Choose Another** (see Weekly schedule).
- **This week and the streak**: seven plates and the bar (see Streak).
- **Protein, Water, Steps and Weight**, four quiet figures, two to a line, with no pictures (the owner's word): today's protein with a round + that logs as much as last time, today's water with one that adds a glass (long-press for other amounts), today's steps or **Connect**, and the latest weight with its change over 30 days, or **Log Weight**. Protein, water and steps have a line filling toward the day's goal. Each opens its page.
- **Weekly Review**, when there's one to do (see Plus).
- **Under them**, lists that follow the state (`todaySections`), each only when it holds something, all coming in together once what they need is read. They stand on the page itself, with no cards:
  - Up Next: **Today's Plan**, **Recovery**, **New Bests** and **Other Workouts**. Welcome Back and Your First Workout: Today's Plan and Other Workouts. Done Today: **Since Last Time**, **Next Up**, Recovery and Other Workouts. Rest Day: Recovery, Next Up and Other Workouts. In Progress: Today's Plan.
  - **Today's Plan**: the workout Start begins, or the one that's running, an exercise a row, with someone doing it: today's target ("3 × 8 · 130 kg", lighter after a break, or its sets alone with nothing done before) and what that asks beyond last time, then last time's working sets ("Last 130 kg × 5, 5, 5"); the sets in all beside the title and the equipment it needs at the foot. While it runs, exercises done have a tick and what was done, and the one to do says so ("Set 1 of 4"). A row opens its exercise. With large text a line that would be cut short takes more of them.
  - **Recovery**: the muscles not yet rested, soonest ready first, each with a line as long as it's still tired and when it's ready ("9 h" within a day, else the weekday), and **Ready**, the muscles trained in the last four weeks that have rested. Its title opens Profile.
  - **New Bests**, **This Week**: each exercise's latest new best this week, its day and the set. A row opens the exercise.
  - **Since Last Time**: what the finished workout did past the last one from its template (or of its name, without one), dated beside the title: each exercise that gained, with its best set and **New Best** or the gain on that workout's best ("+2.5 kg", "+1 rep"). A row opens the exercise.
  - **Next Up**: the next two planned days after today, each with its template's main muscles. A row opens the template's sheet.
  - **Other Workouts**: every template but the one the page is about, best for today first, each as a lifter lit where it trains, with when it was last done ("5 days ago"), ending in **Empty Workout**, unlit, which starts one. A template opens its sheet, with Start, Edit and Duplicate, as on the Workout tab.

Today draws at once: each part keeps its place and stays empty until its numbers arrive, so nothing jumps. Steps stay while access can't be checked or a read fails; Connect shows only when steps are off or were never connected.

Days run from local midnight.

### Water and Steps pages

Each figure on Today leads to its page, which comes up over the tabs, and the chevron or a swipe down puts it away. Water, Steps and Body Weight are one stage (`src/components/stage/`): the number behind its object, the one thing to do at the foot, then lists on the page.

- **Water** is a bottle that's as full as the day, on a dial that says how much to log: turned with a finger or stepped with − and +, starting on the last amount, then **Log 250 ml**. The water runs in and sloshes, and "Logged 250 ml", with **Undo**, takes the goal's place for a moment. Under it **Today**, every drink with its time, each swiped away to delete.
- **Steps** is a flight of stairs lit as far as the day has got, with someone that far up. It refreshes on pull. Until steps are connected the stairs are dark, someone waits at their foot, and the button is **Connect** and the source's name.
- "of 2,500 ml" under the title opens the goal's menu, the same one as in Settings; once it's reached it says so, and Log stands back.
- **Last 7 Days** is seven columns with the average and the days at goal ("2 of 7"); a finger along them reads each. **Last 30 Days** starts with yesterday, newest first, lit only on days that met the goal. A day of Water's opens that day: its bottle and **Drinks**, where what's logged goes to that day at the current time of day.

### Water

- A glass is 250 ml, or 8 fl oz with lb units. Stored in ml; shown in ml with kg units, fl oz with lb units. No separate water unit.
- Goal: 2,500 ml by default, set in Settings. Changing the unit moves it to the nearest goal offered in the new one (2,500 ml ↔ 80 fl oz).
- Entries stay on the device (not written to Apple Health or Health Connect).

### Water reminders

On by default; the notification permission is asked the first time water is ever logged on the phone, and not again from logging. After every 2 hours without water, counting only 9:00 to 21:00, a notification shows the day's total against the goal. Logging reschedules them, wherever it's done, and once the day's goal is met none fire until the next morning. They are scheduled through the end of tomorrow, so they stop if the app goes unopened for longer. Each reminder has a **+ Glass** button, which opens the app and logs a glass. Settings has an on/off switch; the gap and the hours are fixed. The switch reads off while notifications are refused, and turning it on asks, or opens the system's settings once Android has stopped asking.

### Protein

Grams, and nothing else: no foods, no meals (`src/app/protein.tsx`, `src/db/protein.ts`).

- **Goal:** worked out in onboarding from the training goal, the weight and the height (`src/lib/protein.ts`): 1.8 g for each kg to build muscle or get stronger, 2 to lose fat, 1.4 to stay fit. Of what's over a BMI of 25 a quarter counts. Anyone can turn it to another, there or in Settings; someone who never set one sees what they've had and **Set a Goal**.
- **Logging:** the page is someone lit from their feet up as far as the day's got, the grams behind them. The dial round their plinth is how much to log, starting on the last amount, then **Log 30 g**; **Undo** stays for four seconds. ⋯ lists the day's entries, each with a bin that deletes it, then the week on its plates, the goal, and the question at night. The + on Today logs the last amount at once.
- **The question at night:** at the time they chose, "Did you reach 150 g today?" with **Yes** and **No**, only on a night that's still short of the goal. Yes logs what's missing and opens the page as it's lit all the way; No changes nothing. A tap on the notification itself opens the page with the same question. What a Yes logs is never taken for a usual amount. Asked for the next seven nights, so it stops for someone who no longer opens the app.
- Entries sync like water's.

### Steps

- Read only, from Health Connect on Android (a Galaxy Watch reaches it through Samsung Health's Health Connect sync) and Apple Health on iOS (Apple Watch). The app counts no steps itself and stores none.
- Read when the Today tab opens, when the app returns to the foreground, and on pull to refresh. No background sync.
- Goal: 10,000 by default, set in Settings.
- Each day's total comes from Health Connect's aggregate, which merges counts reported by more than one source (a phone and a watch). A range is one grouped read, shared by the screens showing it. Only read access to steps is requested.
- **Connect** asks the system; once Android has stopped asking, the same tap opens Health Connect's settings.
- Until permission is granted the card shows **Connect Health Connect**. Once Android stops showing the request (after two refusals), the button opens Health Connect's settings instead.
- On iOS, HealthKit's statistics merge an iPhone's and an Apple Watch's counts the same way. HealthKit never says whether reading was refused, only whether it was asked, and asks only once: after the prompt the card shows steps, and a refusal reads as 0 until it's allowed under Settings › Health › Data Access. A device without Apple Health (an iPad before iPadOS 17) shows no Steps card. Steps are only read, and there's no background delivery.

### Build order

Each step ends with tests, typecheck and lint passing, its flows checked on the emulator in light and dark mode, and a commit.

1. This spec, then the migration: the `water` table and the three new settings.
2. The Today tab with water logging and the workout card.
3. Water reminders.
4. Steps through Health Connect: the emulator with sample data, then the phone with Samsung Health.
5. Steps through Apple Health, checked in the iOS Simulator only. It needs Xcode 26.4+ (Expo SDK 58), which needs macOS 15.6+.

## Phase 1b

PRs and charts shipped with 1a's polish. The rest, in build order:

1. Body weight
2. Weekly schedule
3. Interval timer
4. Lock-screen timer
5. Sign-in and backup

### Weekly schedule

One template or rest for each day of the week, set from the calendar button on the Workout tab. **Weekly Schedule** lists Monday to Sunday; a day opens a choice of Rest and every template.

With anything planned, Up Next follows the plan instead of the recommendation: today's template until it's done today, then the next planned day's, labelled **Today**, **Tomorrow** or the weekday. A plan is a suggestion: any template can still be started on any day, and a missed day doesn't carry over. Deleting a template makes its days rest days.

**Choose Another**, the arrows beside Start on Today, opens **Today's Workout**: Today's own pick first, then every other template, best for today first (those in rotation before the rest, rested muscles before tired ones, then by score), each with what Today would say of it and how long it took last time, then **Empty Workout** on its own. A choice holds for the rest of the day until a workout begun after it is finished, and Today, its widget and the watch all show it. Choosing Today's own pick goes back to it. The plan never changes, and the choice is this phone's own (`today_choice`): it doesn't sync.

**Reminders**, the three rows under the days, each with a time or Off. They come only once notifications are allowed; picking a time asks for that, as Water Reminders does.

- **Evening Before**, 21:00 unless changed: before each planned day, "Tomorrow: Pull B" with its size. None before a rest day.
- **Workout Day**, off by default: on each planned day, titled with its template, and not today once a workout is finished.
- **Weekly Review**, Sunday 20:00 unless changed: "Your Week Is Ready", once the week has a workout. It opens the review. On that Sunday it takes Evening Before's place and names Monday's workout itself, so an evening never brings two.

They come without the app being opened. None is about a streak or losing one.

**Their pictures.** Every reminder has one, small beside its words and whole once it's opened: the evening's and the day's list every lift with its weight beside the body it trains, the review's has the week's count by the loaded bar, protein's the day's grams by someone lit that far, and water's the day's amount by its bottle. The app draws them (`src/components/widgets/notes.ts`) as it schedules them. One that a tap on a widget has since made untrue, with the app shut, comes without its picture, or not at all where the goal's been reached or there was a drink in the last two hours.

### Streak

Counted in weeks, not days, so rest days are part of it. A week is finished when it has as many workouts as the plan asks for, whichever days they fall on; without a plan, one. Each day counts as the plan had it at that day's end, so changing the plan never changes a week gone by. One missed week **pauses** the streak: the count stays and the next finished week goes on from it. Two in a row end it. It's worked out from the workouts and the schedule each time (`src/lib/streak.ts`, `src/db/streak.ts`), so nothing is stored or synced, and an edited or imported workout counts by itself. Weeks go by the phone's time zone.

**This week** stands under Today's first screen as seven plates, Monday first: a tick on each day trained, a moon on each rest day, an empty rim on a day still planned, or gone by without a workout, and today's rim lit. Rest days still to come, and days nothing was planned for, stand back. A day trained opens its workout, the last one if there were more. Under it is the streak. Workout Done shows the same row.

It's drawn as a barbell (`src/components/bar/`): a plate for each finished week, every fourth one steel, and this week's plate in as many parts as it asks for workouts, those done filled in. **`streak`** shows the bar, the count, the next step, a button that starts the workout Up Next has (Continue Workout while one runs, none once one is done today), **This Week** with what's done and what's planned, and **Plates**, the ones for 4, 12, 26 and 52 weeks and each year after, kept once earned.

### Recommendations

No AI and no network: plain rules over the workout history, in `src/lib/recommend.ts` and `src/lib/progression.ts`. Tests cover both.

**Training Goal** is asked once, in onboarding and Settings: Build Muscle (8–12 reps, 12 sets a week per muscle), Get Stronger (3–6, 8), Lose Fat (8–12, 8), Stay Fit (10–15, 6). Existing users start on Build Muscle.

**Next workout.** The schedule wins. With nothing planned, templates in rotation whose main muscles have rested are scored on recovery (45%), weekly sets still to do (35%) and time since last done (20%). A muscle has rested when it's recovered and two days have passed since it was last trained directly, however fast it seems to recover. With no template rested, Up Next plans a workout: from one split (push, pull, legs or abs), the muscles that are rested and furthest behind this week take turns, compound lifts first, as many exercises as a usual workout has, between 3 and 8, each with its sets from last time. It only uses exercises done in the last four weeks. A tired template shows only when there's too little logged to plan from. A muscle's fatigue halves every 24 hours, or as fast as every 12 for someone who trains it often; sets to failure or RPE 9.5+ count 1.5 times; helper muscles count 0.5 per set. Up Next gives one reason: `Chest still recovering`, `Back 3 of 12 sets this week`, `Chest and Back recovered`. A planned workout only gets the first kind.

**Weights.** With earlier sessions of an exercise, `Try 62.5 kg × 8 · Ease back` sits under its first unfinished working set at the heaviest weight, the `Try` part in the accent colour and the reason in grey. One tap fills the unfinished normal and failure sets at that weight, plus empty ones, so the ramp-up and back-off sets of a pyramid stay as they are. It leaves once those match. Warm-ups and drop sets are ignored. Finishing a workout never changes its template. Effort is inferred: reps falling by a quarter or more, failure, or RPE 9.5+ hold the weight; reaching the top of the range, or RPE 7 or lower, adds it; slipping across three sessions or a four-week gap backs off 10%. Get Stronger's 3–6 reps apply to compound lifts, read from the exercise name; anything else uses 8–12.

Targets land on weights the equipment allows: barbells and dumbbells move in 2.5 kg or 5 lb, machines and cables in 5 kg or 10 lb, kettlebells in 4 kg or 5 lb. An exercise's history can only narrow that to another real jump, such as 5 kg on a barbell, or 1.25 kg once fine plates have been logged. A barbell never goes below the 20 kg or 45 lb bar unless less has been logged; EZ, trap, hex and Smith bars have no bar floor.

Weekly sets and rep ranges for Build Muscle follow the research; the Get Stronger, Lose Fat and Stay Fit numbers and the recovery constants are defaults chosen for this app.

### Widgets

Five, on both platforms, in the app's own look: its stage, dark or light with the phone, the lit body or iron on it, and one white button at most. They're native code (`targets/widgets` on iPhone, `modules/home-widgets` on Android) drawing what the app last wrote, so they're right with the app shut.

- **Today** (small, medium and large) is the day's workout on the body it trains: how long it took last time, its first lifts, **Start**, and what tomorrow is. The large one lists the lifts with their weights, as many as fit under the body and then how many more there are, and so does the medium on Android, where cells are taller, by their names alone where it's narrow. Start opens `/start`, which starts the template and lands on the workout; anywhere else opens the app. With a workout under way it has the lift and set that are up, the time since it began, **Resume**, the sets done, and the bar heating along the foot. Once the day's workout is done, that stands at the top with a tick and the next one takes the stage. On a rest day someone's resting, with what's next beside them.
- **This Week** (small and large) is the days trained against the plan ("2 of 4") over the week's plates, as on Today, with each day's steps above its plate once steps are connected. The large one says what each day is for. On Android one as wide but lower has what's next, with its body, over larger plates. It opens Profile.
- **Streak** (small) is the weeks in a row on the loaded bar, and what the next one takes.
- **Protein** and **Water** (small) are the day's amount of its goal, by someone lit from their feet up or a bottle filling. Their button logs the usual amount, or a glass, there and then.
- **On the iPhone's Lock Screen:** Today as a rectangle or in the line by the date, and the other four as circles.

Widgets can't read the database, so `WidgetSync` at the root writes `WidgetData` whenever it changes: today and the 13 days after it, each worked out as it would be then (`src/db/widget-days.ts`) and already in words. The phone only picks the day it is; past the last they're a plain way in. A workout under way isn't in it, as nothing of those days changes before it's finished: widgets read that from the lock-screen card's memory. A tap on a button is kept with its own time until the app next runs and writes it down, and the widget counts it meanwhile.

Their pictures are drawn once by the app in the person's accent, for the dark and for the light, and kept as files (`src/components/widgets/pictures.ts`). A widget without its picture yet shows the rest. An app put away as it draws them goes on once it's back in front.

On Android, `StepsWorker` also reads steps from Health Connect about every 30 minutes with the app closed, which needs the background read permission. It's asked for when steps are connected, or once if This Week is placed after that. On iPhone steps are read only while the app runs. Android redraws the widgets at midnight (to the second with exact alarms allowed, within ten minutes otherwise) and every three hours; iOS is given an entry for each midnight.

`/start` only starts a workout for the app's own widget, which adds a key no other app can read: on Android it's in the module's private storage, on iPhone in the Keychain, reaching the widget through the App Group that only this app and its extension share. Any other `dailygoals://start` link, or one for a template that has gone, just opens the app.

### Watch app

A standalone Wear OS app in `watch/` (Kotlin and Compose for Wear OS), for a Galaxy Watch 4 or newer. It's its own Gradle project, so it can't touch the phone's build, and shares the phone's package name and signing key, which the Data Layer requires. It's installed from a Mac over wireless debugging, not the Play Store.

- **It starts your templates.** The phone sends each template with its sets, last time's values, `Try` targets and the Up Next pick, so the watch has no recommendation engine. Up Next comes first, with its reason.
- **One set at a time.** Weight and reps are wheels: the bezel turns the selected one, a drag turns either, and steps follow the equipment's real jumps. `‹ ›` move between sets, the check logs one, and the line above them shows `Try`, which a tap fills, or `Last`. The next set after a check is the first one left after it, then any skipped. The time of day stays at the top, on the set and through rest as on every other screen, and two dots at the foot show which of the workout's two pages this is.
- **Rest starts itself** and buzzes when it ends with the screen off or the app closed. Its countdown sits between round −15 and +15 buttons, the widest part of a round screen, over the next set, the heart-rate card and a filled Skip. Tapping the next set opens it to edit, with the countdown as a pill that leads back. Unchecking the set just checked ends its rest.
- **The second page** has the workout's name and clock, each exercise with a ring of its sets done, and Finish and Discard. Tapping an exercise opens its first set left. Finish with sets left asks on the button itself: "Finish? 3 left".
- **Heart rate** is measured through the whole workout, once the app has been opened for it, for at most 6 hours from its start. A foreground service (type `health`, with the workout's ongoing notice) keeps the heart-rate sensor listening while the screen is off, using the wake-up sensor where the watch has one, with readings batched at most 5 s late. Without a wake-up sensor, readings are kept only while the screen is lit, and the gaps stay gaps: nothing is drawn or saved across them. The set page shows a pill with the BPM and the last two minutes, beside the set's place (on a small watch with a rest running, the BPM alone); the rest page a card with the BPM, the line and its lowest and highest readings over a faint grid, never a drawn waveform. Each fades in and out; while the workout is measured its room is kept without a reading, so the countdown, its buttons and the rest clock never move as readings come and go. Each reads to a screen reader as "Heart rate, 128 beats per minute". Both are hidden without the permission, a sensor or a reading in the last 10 s. A reading is kept at most every 5 s, and a new high always, so Max is the true peak. When the workout ends, the readings go to the phone as their own document; a discarded workout's are deleted. They're left out of the watch's backup.
- **History** lists the last 20 workouts under the templates, each with its first two exercises, and each opens its time, volume, PRs and every set, with Copy Workout to start it again, as on the phone. The phone sends them with the templates. A workout finished on the watch shows at once. The phone sends the ids of the workouts it has finished or deleted, and the watch drops its own copy of those, so a workout deleted on the phone leaves the watch too.
- **Sync**, above History, asks the phone to take in what's waiting and send everything again. The phone can only answer while its app is running; otherwise the button says to open it.
- **An ongoing activity** brings the workout back after the screen sleeps, and its chip on the watch face shows rest counting down or the workout's clock. The workout is kept in a file, written whole or not at all, so a closed app reopens where it was.
- **A workout with no exercises**, started empty on the phone, shows its name, clock and "Add exercises on your phone".
- **Always-on display.** With the watch's Always On Display turned on, a workout stays on the dimmed screen in place of the watch face: the exercise, the set's place (`2/4`, then `Rest`, `Timing` or `Done` where that's so) and its values, under the time of day. Nothing there counts seconds, since the display is only redrawn about once a minute: a rest's end still buzzes, and `Rest` goes from the display then. The clocks and sliding names stop until the screen is fully on again; heart rate loses its number and keeps its last two minutes as a dim line, redrawn each minute, with no lowest and highest beside it, as minute-old numbers would read as live, where the page, the set and the wheel the bezel turns are as they were left. A watch whose system doesn't report its always-on display behaves as before.
- **Long names slide.** A name too long for its line slides past and rests at its start before going again, for as long as the screen is fully on: a template's or workout's name in the lists, the exercise on the set's page, the next set on the rest page and the workout's name on the second page. A name that fits keeps still.

How the two sides stay together, in `src/lib/watch-sync.ts`, `src/db/watch.ts` and `watch/src/main/java/com/nivedin/dailygoals/Store.kt`:

- Each side publishes its whole workout to the Data Layer, not events, so an update can be lost, repeated or late without harm. Items wait on the device until the other is in reach.
- Rows keep their UUIDs across devices and the newest `updated_at` wins, set by set. The phone owns the structure; the watch only changes values and checks.
- A workout the phone doesn't have yet becomes its active one, unless another is running. Then it waits until it's finished and saves as its own workout: two workouts are never merged. The same goes the other way.
- The phone only takes things in while the app runs, so a workout finished on the watch appears the next time the app opens.
- A workout ended on the watch is kept there until the Data Layer has it, and is never taken up again as running, however late the phone's old copy arrives. One the phone ended while the watch was out of reach goes from the watch when the phone lists it as taken in.
- Documents carry a version, `v`. A key added as optional needs no new version; a change an older app can't read does, and then the older side leaves the document alone and the watch says **Update the watch app**. `src/db/watch.test.ts` writes what the phone sends to `fixtures/watch-sync/phone.json`, and the watch's tests read it, so the two can't drift apart unnoticed.
- **Heart rate** has paths of its own, so it never touches the workout's merge. While the phone shows the running workout and is in front, it sends `/phone/heart` (empty) to the watches in Bluetooth reach, at once and every 30 s; never over Google's cloud. A watch answers for 45 s after each, to that phone only and only while it's still in Bluetooth reach (looked at before each message), with `/watch/heart/live` messages, at most every 5 s and only with a reading at most 10 s old, holding the readings of the last two minutes. The phone shows them for 15 s after the last, from the first watch that sent one for the workout. When the workout leaves the watch, every reading kept goes as the item `/watch/heart/<workout id>`, a `WatchHeart` (`src/lib/watch-sync.ts`), which the phone takes in once its workout is here and finished, then deletes. One for a workout the phone never gets is forgotten 30 days after its newest reading, on either side. These are new paths, so `WATCH_VERSION` stays 1. `fixtures/watch-sync/watch-heart.json` is written by hand: the phone's tests take it in, and the watch's write it back key for key.
- The unit comes with the workout as well as the plan. Up Next carries the day it was picked for: on a later day the watch drops its reason, and it drops the pick once that workout is finished on the watch.

### Apple Watch app

The watchOS twin of the Wear app, in `targets/watch/` (Swift and SwiftUI, watchOS 10 or later), built into the iPhone app and installed with it: the same templates, set page, rest, second page, History and Sync, from the same documents. It's a companion app, so it needs the iPhone app installed. Where it differs:

- **The link** is WatchConnectivity: each side's application context is its whole state, deflated, and the phone acknowledges a watch workout by the hash of the bytes it took in (`docs/apple-watch-plan.md` §B.2 and §B.4).
- **The crown** turns the chosen wheel. There's no drag, so a sideways swipe on the wheels still turns the page.
- **A workout session.** With the app frontmost, a running workout starts HealthKit's strength training session, from the workout's own start. It asks once, on the watch, to save workouts and read heart rate. The session keeps the app running with the wrist down, so a rest's end and a stopwatch reaching its time buzz on time. It stops measuring 6 hours after the start. A session the system ended, as when another app's workout starts, isn't taken back, and one left running when the app was closed is picked up again if it's the running workout's.
- **Saved to Apple Health.** A workout finished on the watch is saved there by the watch, with its heart rate, and its document says so (`health_saved`). The phone then never writes it to Apple Health, and keeps that in `health_by_watch`, on the phone only, so the workout is there once: each app can only replace or delete what it saved, so an edit or delete on the phone doesn't reach the watch's copy. One discarded, or ended on the phone, is let go, and the phone saves it as ever.
- **Without a session** (Apple Health not allowed, or another app's workout running), a notification says a rest's end ("Rest over") and a stopwatch reaching its time. Notifications are asked for only then. With the app on screen it buzzes itself instead.
- **Heart rate** comes from the session: the same pill beside the set's place and, over a rest, the same card, with the time on its own above it and −15, Skip and +15 in a row under it (the ring and its side buttons, without a session). The watch keeps only the last two minutes; Apple Health keeps every reading, and the iPhone's finished-workout card reads them there, so nothing is handed over afterwards. While the phone shows the workout it sends a `heart` message at once and every 30 s, and the watch answers for 45 s with `heart_live` messages holding the line, at most every 5 s, while the phone's app can hear them.
- **Always On:** clocks say `Rest` or `Timing` instead of counting, the ring stops, and heart rate keeps its line, dim, without numbers, as on Wear.
- **Long names slide**, as on Wear: on Home, the set page, the next set over the heart's card, and the second page.


From the Workout tab's **+** menu. Work (40 seconds) and Rest (20 seconds, or Off) are set on the rest dial, Work at least 0:05, and Rounds (8) from a list; all three are remembered in `setting`. There's no rest after the last round. It stands alone: nothing is logged.

While it runs, the screen shows the phase, a ring counting down, the time and the round, with Pause and End, and stays awake. Android's back asks "End timer?" first. Each change beeps and buzzes in the app; in the background, a scheduled notification sounds instead, on time where Android allows exact alarms (see Exact alarms). Those notifications clear when the timer ends. Timing comes from the start timestamp, so it survives the background, and pausing moves that timestamp on.

### The workout on the lock screen

From its start to its end a workout is on the lock screen: a Live Activity on iPhone, in the Dynamic Island too, and a notification on Android, from Android 16 a Live Update.

- **A set:** the lift, its weight and reps, "Set 3 of 4", the body with what it trains lit, and **Log Set 3 of 4**. A timed set has **Start**, then its clock and **Stop**. One that needs something typed opens the app.
- **A rest:** the time left, what's next, **+15** and **Skip**. On iPhone the bar cools under the clock as it runs down. From Android 17 the time is large there, in place of the bar and the picture, as it is for a timed set.
- **At a rest's end** it's the set again, under **Rest over**, and the phone sounds once, unless the app is in front. The same goes for a timed set reaching its time. On Android it's the card itself that sounds, so there's never a second notification saying the same. A rest the watch is timing isn't told of here.
- **Swiped away,** it stays away for that workout. A rest's end still sounds, by a notification of its own.

Every button works with the app asleep or shut. On iPhone the number a tap is about pulses until the card has changed, as iOS may first have to start the app. An app the phone starts for a tap has none of its JavaScript, so the card is given the sets still to come (`CardPlan` in `src/lib/workout-card.ts`, by `CardSync`) and goes on by itself. Each tap is kept, with its own time, until the app writes it down (`applyCardTap` in `src/db/card.ts`), and until then nothing the app says puts the card back.

On iPhone it has its own permission, which iOS asks for itself, and can only be put up while the app's in front. It needs the App Group `group.com.nivedin.dailygoals`, which a free Apple team can't provision: signing for a device then fails for the whole app. On Android it needs notifications allowed, asked at the first rest.

**Exact alarms.** "Rest over", a stopwatch's time reached and the Interval Timer's changes are alarms set to the second, which needs Android's `SCHEDULE_EXACT_ALARM` (`USE_EXACT_ALARM` is kept by Google Play for alarm clocks and calendars). Android 12 and 13 allow it from the start; from Android 14 it starts off, behind the **Alarms & reminders** switch in system settings. The first time a rest or the Interval Timer asks to show notifications and is allowed, that switch's page opens next, that once (`src/lib/exact-alarms.ts`). While it's off, Settings has an **Alarms & Reminders** switch under Default Rest Timer that opens the same page, and the alerts are set as closely as the system allows, so they can come late. The watch app does the same: the page opens once, after notifications are allowed on first opening it, and a rest's end buzzes as closely as the system allows without it.

### Onboarding

Shown once, before anything else (`src/app/onboarding.tsx`): the first screen, then a question a page. Every question can be skipped, and nothing needs an account.

**The first screen** (`src/components/welcome/`) says what the app is: the W, lit, over someone holding a deadlift in a dark gym, then the name, "The workout tracker that tells you what to lift next", **Get Started**, and **Sign In** for someone who has an account. It's dark in either theme, and its red is the brand's, not the accent. It opens out of the splash screen, whose W goes up to become the lamp of the room (`src/lib/welcome/opening.ts`), and in its light the bar comes off the floor. A touch on the picture is another rep. With Reduce Motion on it's all there, and still.

**The questions**, in order (`src/lib/onboarding/steps.ts`), each answered by its picture:

- **Name**, typed onto a bar that's held overhead, as the day's workout stands on Today.
- **What are you training for?** Build Muscle, Get Stronger, Lose Fat or Stay Fit: someone on a plinth does it.
- **How long have you lifted?** New, A Year or Two, Longer: the weight on their bar.
- **What do you train with?** Full Gym, Dumbbells, No Equipment: what's in their hands, or nothing.
- **Which days do you train?** The week, a row a day, each with its workout or Rest, on the days that go with how long they've lifted until they're changed. A tap turns a workout into rest or back, and the plan is made again with it. Beside the rows stands someone with the muscles of one day lit: the first they'll train, or the last they touched. They turn round for a day whose muscles are behind them, and on a rest day none are lit.
- **What do you weigh?** and **How tall are you?** on a plinth whose edge is a dial: it's turned, or stepped with − and +, and a touch on the weight types it. In kg and cm, or lb and ft.
- **Your daily protein**, worked out from those (see Protein): the light comes up them as the grams count up. "1.8 g for each kg" opens the sum.
- **One question at night**: when to ask if the day's protein was reached. **Ask Me** asks for notifications; **Not Now** leaves it off.
- **Every day**: the goals for protein, water and steps.
- **Pick a color**, on the first workout as Today will have it.
- **Save your workouts**: sign in, or **Not Now**.

Height, protein and the question at night are left out when the weight's skipped. What's skipped stays as it was: a weight nobody turned to logs nothing.

**The first plan** (`src/lib/onboarding/plan.ts`, `src/db/starter.ts`) comes from the answers: the whole body up to three days a week, upper and lower on four, push, pull and legs on more, with exercises for what they have, 2 sets each for someone new and 3 for others, and the weights left for the first time to set. Its workouts are templates of their own, on the weekly schedule, the first of them on the next training day. Someone who has a template or a workout already gets none.

**Coming back.** Signing in to an account with data stops at **Welcome Back**, with what it holds ("142 Workouts, 6 Templates"). **Restore** opens Today, where the data comes down under a **Fetching Workouts** pill. **Start Fresh** asks "Delete your account’s data?", then empties the account and goes on as for a new one. Back leaves the sign-in, with nothing touched. A new account goes on with the name Google or Apple gave; Apple's is saved without asking for it again, and any name can be changed in Settings.

It's a one-way door: `onboarded` in `setting` guards the routes with `Stack.Protected`, so once it's set the screen is gone and back can't reach it. The last picture goes to where Today has it, and Today comes up round it (`Home` in `src/app/_layout.tsx`). The name shows in Today's greeting and as the Profile title.

### Profile

A third tab, next to Today and Workout. The title is your name, or Profile without one. There's no photo. The first screen is one large number, every workout so far, with your body in front of it on a turntable (`src/components/tabs/self-hero.tsx`); beside the number are the hours in all, and at the body's feet the days trained this week against the plan ("3 of 4 workouts this week", or "2 workouts this week" without one) and how many of the six main muscles have had the sets their goal asks for ("2 of 6 muscles on goal"). Nothing here is stored: it's all worked out from finished workouts.

**Sets in 7 days** is the body with the six main muscles beside it, the front's on the left (Shoulders, Chest, Quads) and the back's on the right (Back, Glutes, Hamstrings), each near its height on the body. Each shows its sets in the last seven days, the same sets Up Next counts, so an assisting muscle counts half and warm-ups don't count, of the least the Training Goal asks for in a week ("9 of 10"), over a line that fills on the way there. Once it's there it has a tick and its line is in the accent. The goal's weekly range is 10 to 14 sets for Build Muscle, 6 to 10 for Get Stronger, 4 to 8 for Stay Fit. The body turns with a swipe and carries on with a flick, and each muscle on it fills towards the accent as it nears its weekly sets. Tapping a muscle, beside the body or on it, lights only that one and turns the body to face it, the others beside it fade back, and the body's feet say its sets of the goal's range ("9 of 10–14 sets"), whether it's rested and when it was last trained; one that isn't beside the body has no range. Tapping it again, or away, or turning the body, clears it.

**Lifts** follows up to four weighted exercises done in two workouts or more in the last four weeks: those done earliest in a workout first, as main lifts lead one, then the most done. Each is a row with the estimated 1RM of the latest workout's best set, to the whole kg or lb in the exercise's own unit, its change over the four weeks, and **PR** when a set in the last seven days beat every set before them. One is chosen, the first to begin with: one large lifter beside the rows does it, and under them a line goes through each day's best. A finger along the line reads a day, with its set and the estimate. A row that's tapped is chosen, and the chosen one, tapped, opens its exercise. Until a lift has been done twice there's no Lifts.

**The year** is this year day by day, four months to a row: days trained are lit, this week's planned days still to come are ringed, and so is today. Its heading, the year with its workouts ("16 workouts"), opens the Calendar on this month, and a month opens it on that one.

**Body Weight** has the latest weight and its change in 30 days, as the Body Weight page has them, a round **+** that logs one, and a line through the weights the change counts, read day by day with a finger. Its heading opens that page. Before the first weight it's only **Log Weight**.

After Finish the W comes up in the card's corner as the same body comes up in the accent colour and turns to the side that did the most. Worked muscles light up, the most-worked brightest, helpers at half, with the top three named below. Tapping one shows its sets. A workout with nothing to show, such as only cardio, has no body.

An exercise's page shows the same body with the muscle it trains in the accent and its helpers at half, turned to face them. In a workout each exercise has its lifter beside its name, at the moment of the clip that shows it best and with the muscles it trains lit, or the body standing where there's no clip; logging a set plays one rep of it. The Time, Volume and Sets strip ends with the body and what the whole workout trains, each muscle by its share of the working sets. These are pictures in the app, coloured in the accent as they're shown. Elsewhere, stills of the body are drawn once offscreen and kept for the session, so they cost no more than images. A workout finished on the watch goes straight to History.

It's one mesh in `assets/body/body.bin`, built by `scripts/body-rig/export.py`, and it only draws while something on it moves. The model is CC BY-SA 4.0, credited in Settings and in `assets/body/LICENSE.md`.

### Accent colour

Settings has one row of swatches: Burgundy (the default), Ember, Amber, Forest, Teal, Ocean, Indigo and Plum, listed in `src/constants/accents.ts`. The choice is the `accent` setting and applies at once, to everything that was burgundy: buttons, tabs, charts, gradients, template cards, the widgets and the workout on the lock screen. The splash screen and app icon stay burgundy, because they're fixed at build time.

### Connecting health

Settings has a switch named after the steps source: Apple Health on iPhone, Samsung Health on Samsung phones, Health Connect on other Android phones. Samsung Health still reaches the app through Health Connect.

Turning it off sets `health_connected` to false and the app stops reading steps, so Today shows the Connect button again. The system's permission stays as it is: Health Connect's revoke only takes effect after an app restart, and HealthKit has no revoke. Turning it back on, or tapping Connect, asks the system only if it needs to.

A second switch, **Save Workouts and Weight**, writes to the same source: Health Connect on Android, Apple Health on iPhone. Each finished workout goes as a strength training session with its times (and its name, in Health Connect, which has a title), and each day's body weight in kg, marked as entered by hand. No energy or distance is written. It's off until turned on, which asks for those two write permissions and stays off if they're refused. On Android it asks for heart rate too, which is optional: given, each workout's heart rate from the watch is written beside its session as one series within the workout's times, under the client id `<workout id>/heart`, marked as measured by a watch; refused, saving stays on without it. It's asked by turning the switch off and on again; given later in Health Connect's own settings, the heart rate that waited is written at the next save, as far back as saving reaches. It writes what was logged in the 30 days before it was turned on and everything after, when the app is open. An edit replaces what was written and a delete removes it, since each record carries the row's id and its `updated_at` as the version (Health Connect's client record id and version; HealthKit's sync identifier and sync version). A workout an Apple Watch saved to Apple Health itself (`health_saved`) is never written by the phone, see Apple Watch app. On iPhone, Apple Health's heart rate is read for a finished workout's times, from the one source with the most readings there, and never written or kept by the phone (an Apple Watch's session saves its own); reading it is asked the first time a finished workout opens, and HealthKit remembers that it asked. With Apple Health disconnected in Settings, it's neither asked nor read. Nothing else is read. The switch belongs to the phone and doesn't sync.

Heart rate never reaches our server: `workout_heart` has no sync triggers and isn't in `syncedTables`. It's never in the CSV export and never logged. It's in the phone's database, which is part of Android's own device backup, as workouts are. Signing in keeps it for the workouts the account brings back, and signing out without keeping data deletes it.

Taking either permission away later, in Health Connect or the Health app, turns the switch off the next time the app saves. HealthKit asks about each permission only once and, unlike reading, says when writing was refused: turned on after a refusal, the switch stays off and says **Allow Wellstead in Health › Profile › Apps.** On Android, a refusal Android answers itself opens Health Connect's settings instead.

### Body weight

One weight a day; logging again that day replaces it, and when two phones each logged the day before syncing, the later one stands. Stored in kg, shown in the app's unit.

- **On Today and Profile:** Today has the latest weight, or **Log Weight** until the first. Both have the 30-day change (since the closest weight at least 30 days before the latest, or the oldest there is). Both open the Body Weight page, and Profile logs one with **+** too.
- **Body Weight page:** someone on scales, the weight behind them. The dial round their feet is what's logged, turned or stepped with − and + from the last weight (70 kg or 154.3 lb before the first), then **Log 78.4 kg**, which stands back while that day already has that weight. The day under the title is a menu of the last 14, and choosing one brings the dial to what it had, unless it's been turned. What was just logged can be undone. Under it a line through the range, read day by day with a finger, its change in 30 days beside the heading, then each day's weight, swiped away to delete. The heading is a menu: Last 90 Days, Last Year or All.
- **The range** is 20 to 300 kg, or 44 to 660 lb, in tenths; each step ticks. **Log Weight** on Today and Profile opens the page.

### Sign-in and backup

Optional: the app does everything without an account, and offline. Signing in with Apple (iPhone) or Google backs everything up and keeps every phone signed in to the account in step, with nothing to press. Android signs in with Google alone. Google on iPhone uses its own iOS client (`GOOGLE_IOS_CLIENT_ID` in `src/lib/account.ts`, and its reversed form as the `iosUrlScheme` of `react-native-nitro-google-signin` in `app.json`).

- **Where:** the sign-in buttons under **Sign In** on the first screen and at onboarding's last question (see Onboarding), and at the top of Settings: on iPhone Apple's own **Continue with Apple** button (`src/components/apple-button.tsx`, black in light mode, white in dark) and Google's **Continue with Google** (`src/components/google-button.tsx`); on Android a Continue with Google row. Under them, wherever they show: "By continuing, you agree to the Terms and Privacy Policy.", each name opening its page. Settings has both as rows above Delete Account, signed in or not. Signed in, that group shows the name, email and photo (a person glyph and **Signed In** when the account has neither name nor email), **Sync** (Synced just now, Syncing…, Offline · 2 changes waiting) and **Sign Out**. A second group, with no header, lists each way into the account, **Sign in with Apple** and **Sign in with Google**, each with its email (Apple's may be a private relay address, which is where to find it), then the buttons to add the one it hasn't got: Continue with Apple on iPhone, and Continue with Google where this phone signs in with Google and the account has no Apple sign-in. It shows when the account has Apple, has both, or can add one here, so a Google-only account on Android sees nothing new. Settings asks the server for the list each time it opens online (`GET /account`), so one added on another phone shows. **Delete Account** sits alone at the bottom of Settings. Confirmations are the question alone: "Replace this phone’s data?", "Lose 3 unsynced changes?", "Delete account?", "Remove Sign in with Google?", "Switch to that account?".
- **Linking:** an account has at most one Apple and one Google identity, and accounts are never matched or merged by email (Apple's may be a relay). Adding one that belongs to no account adds it. Adding one that belongs to an account without content (no workouts, templates, weigh-ins, drinks, custom exercises, folders or schedule) moves it here, and that account goes, with its settings, once nothing else signs in to it. Adding one whose account has content changes nothing and asks **Switch to that account?**: **Switch** sends what's waiting (asking "Lose 3 unsynced changes?" if it can't), shows the sheet again and signs this phone in to that account, whose data takes this phone's place; the session of the account it leaves ends. Tapping a way in offers **Remove** only while another stays that this phone can sign in with, so neither phone is ever left unable to sign back in, and only when this phone can prove again, with its sheet, the way in going or one the account had before it: one added later never takes away one added earlier (a moved one counts as added when it moved). So on Android, Google can't be removed while Apple is the other, nor Apple when it came first. After the confirmation, the sheet shows; backing out of it changes nothing. Removing keeps every phone signed in, so after removing a compromised one, use Sign Out Everywhere. An Apple-only account can't be used on Android, and isn't offered Google: signing in there with Google makes a new account. For the same reason Google can't be removed from an account with Apple, which would leave its Android phones unable to sign back in. Two accounts with data stay two: to combine them, sign in to one, delete the other account from a phone that keeps its data, then sign in again and choose Both.
- **First sign-in with data on both sides:** a sheet asks which to keep: Both, This Phone or Your Account, each with what it holds ("12 workouts, 3 templates"). Replacing either side asks once more. With data on one side only there's no question: it goes to the other. Whenever the account's data replaces the phone's, nobody waits for it: the phone is signed in at once and the data comes with the syncs that follow, while a **Fetching Workouts** pill floats above the tab bar. Until a setting arrives the app shows its default, so the accent can change a few seconds in. Both doesn't double a workout the two sides already share, by name and start minute, as after importing the same file on two phones. After This Phone, the account's other phones take what it holds now at their next sync, keeping only what they logged since their last one.
- **Sign Out** sends what's waiting first, then clears the phone back to Welcome; signing in again brings it all back. If changes couldn't be sent, it says how many and asks before losing them. The same sheet has **Sign Out Everywhere**, which also ends the account's sessions on every other phone; each finds itself signed out at its next sync and keeps its data. Signing out offline still ends the session: the phone keeps its token aside (`sessions_left` in the secure store) and tells the server on opening the app or when the connection returns.
- **Delete Account** removes the account and everything on the server. On iPhone, an account with Sign in with Apple shows Apple's sheet once more, and backing out of it deletes nothing; when the sheet fails instead (no Apple Account on the iPhone, Apple unreachable), deletion goes ahead without it. The server withdraws the grant the sheet's code stands for, even when that iPhone's Apple Account isn't the account's, and any Apple grant it holds. Google's grant is withdrawn only by a phone that signs in with Google and can restore that Google sign-in (Android, and iPhone once Google is offered there); otherwise it stays on the Google account until removed at myaccount.google.com/permissions, as the Privacy Policy says. Without the Apple key set on the server, deletion goes ahead and the withdrawal is logged as skipped. The phone keeps its data, signed out. Other phones on the account find themselves signed out the next time they sync, and keep theirs.
- **When it syncs:** on opening the app, two seconds after a change, when the connection returns, 15 seconds after a failure, and every minute while open. Offline, changes wait in `sync_change` and nothing else changes.

How it works:

- **Server** (`server/`): one Cloudflare Worker. A D1 database holds only accounts and sessions. Each account's rows live in its own SQLite Durable Object (`UserData`), so there's no single database to outgrow. Sign-in sends Google's ID token or Apple's identity token; the Worker checks it, then hands back its own session token, kept in the phone's secure store (on iPhone, in the Keychain for this device only, readable once it's been unlocked after a restart). Only the token's hash is stored. A session unused for 90 days ends, and an account keeps its 20 most recent. On iPhone a token the Keychain kept through a reinstall is ended at the next sign-in.
- **Identities:** D1's `identity` table holds each way into an account (provider and subject), so one account can have Apple and Google. Account ids never change, so every Durable Object and session still matches. `account.google_sub` stays as a mirror the Worker before identities read: the account's Google subject, or `'none:'` and its id when it has none, which no Google subject equals, so a rollback still finds every Google user's account. An account the Worker before made without an identity row is adopted at its next Google sign-in or add. An identity's `created_at` is when it joined its account, which decides what may remove it.
- **Checking a sign-in:** Google's against Google's keys and the Web client ID (iPhone's tokens carry it too). Apple's against Apple's keys, issuer `https://appleid.apple.com`, audience `com.nivedin.dailygoals`, unexpired, issued within 10 minutes, and a nonce used once: the phone makes a random one, Apple gets its SHA-256 and puts that in the token, and the server gets the nonce itself, checks it hashes to the token's, and refuses it a second time while the token could still be accepted. The server issues no nonces: the token's age and the used-once list already bound a replay, without a round trip before every sheet. Apple gives a name only the first time someone signs in, so the phone keeps it in the secure store until the server has it; email comes only from Apple's signed token, and only fills what the account doesn't have. Google's sign-in replaces the name, email and photo, as it always has.
- **Apple's grant:** at an Apple sign-in the server exchanges the authorization code for Apple's refresh token, in the background, and keeps it; Delete Account and removing Apple revoke it. Its key is three Worker secrets, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`; without them signing in works and revocation is logged as skipped.
- **Accepted risk:** a stolen session token could add its holder's own Apple ID or Google account to the account. It can't remove the owner's: removing needs a fresh proof of the way in going or of one added before it (`unlink` in `server/src/accounts.ts`), so the stranger's, added later, can never take away the owner's, and the owner's can always take away the stranger's. Every way in is listed with its email in Settings; removing the stranger's and then Sign Out Everywhere evicts it. Deleting the account still needs only the session.
- **Closed storage:** before an account without content goes (its last way in moved to another account), its Durable Object is checked and closed in one transaction, and a closed one refuses syncs and Replace with 503, which the phone retries. A move that doesn't happen opens it again. Deleted storage stays closed, so a sync already past signing in can't fill it again.
- **App Review 4.8** is met by Sign in with Apple beside Google, and isn't triggered while Google is hidden on iPhone.
- **Routes:** `POST /auth/google` and `/auth/apple` sign in; `GET /account` gives the profile and ways in; `POST /account/identities/google|apple` adds one, with that provider's proof, and `DELETE` removes one, with a fresh proof `{ google }` or `{ apple }` (`UnlinkRequest`) of it or of one added before it (409 `in_use`, `has_provider` or `last`, 403 `not_allowed`, and a 401 there is a failed proof, not a signed-out phone); `DELETE /account` takes an optional Apple proof.
- **Limits:** sign-ins are slowed by address and everything else by account (Workers rate limiting, counted per location, so loose). A sign-in body over 16 KB or a sync over 4 MB is refused, and an account past 200 MB takes no more rows. A row over 100,000 characters as JSON, hundreds of times what the app writes, is left out by both sides: the phone doesn't send one and the server doesn't keep one, so neither holds a row the other can't take back.
- **Protocol** (`src/lib/sync-protocol.ts`): the phone sends rows it changed and its cursor; the server keeps the newer of each row by `updated_at`, and answers with rows other phones wrote since the cursor. Rows are stored whole as JSON, so a new table or column syncs without a server change, and a column a phone on an older version doesn't send stays as a newer one left it. 500 rows up and 1000 down per request at most, and a million characters of them either way so a request of long rows stays under the server's limit, repeated until both sides agree. The server counts the times an account's data was replaced whole, its `epoch`, and sends it with every answer; it takes nothing in from a phone that names an older one, and that phone starts over from what the account has.
- **Phone** (`src/db/sync.ts`): triggers on every synced table record inserts and updates in `sync_change` while an account is signed in. Rows pulled in don't count as changes. A table added later needs its own triggers, from `recordChanges` in a migration. `onboarded`, `health_connected`, `background_steps_asked`, `health_write`, `health_write_since`, `health_heart`, `voice_logging` and `today_choice` belong to the phone and don't sync. `workout_heart` stays on the phone: as signing in with the account's data deletes every workout outright and brings the same ids back, it has no trigger on a hard delete, and heart rate without a workout is dropped only once a sync has caught up (and at the end of a replace). Signing out without keeping data empties it, and Both moves a shared workout's heart rate to the account's copy. Untouched library exercises are dated 0, the same on every phone, so an edit anywhere is newer. A change is always dated after the row it replaces (the `_newer` triggers), so one made after a row arrived from a phone whose clock runs fast still wins. A row this version of the app can't store is left out without holding up the rest, and so is one whose key or date inside differs from what it was sent under. Fetching all of an account starts over if another phone replaces it between two pages. Rows pulled in are written many to a statement, by table: an account's whole history comes at sign-in, and a statement a row took most of a minute for 12,000. Screens re-read only once a transaction is done (`settled` in `src/db/transaction.ts`): reading between its statements showed it half done, and held each next write up behind every query.
- **One transaction at a time** (`src/db/transaction.ts`): every transaction waits its turn in a queue. The app has one database connection, and expo-sqlite lets a second transaction begin inside the first and undo it, which sync running beside a tap on Finish would otherwise do.

## Phase 3: paid plans

Planned on 2026-11-10. Plus is built; Coach isn't. Everything in phases 1 and 2 stays free for everyone; nothing that exists moves behind a price. Two plans are sold, by the month or the year, to the USA and Europe first, in English.

| Plan | For | Monthly | Yearly |
|---|---|---|---|
| **Wellstead Plus** | A lifter who wants AI | $5.99 | $39.99 |
| **Wellstead Coach**, up to 15 clients | A trainer | $14.99 | $119.99 |
| **Wellstead Coach**, unlimited clients | A trainer | $29.99 | $249.99 |

Coach includes Plus. A trainer's first client is free. Prices are set in USD and the stores convert them elsewhere. There's no one-time purchase.

### Order

1. **The free app on both stores:** the app's own signing key in place of the debug one, Sign in with Apple beside Google on iOS (App Review guideline 4.8; built), Terms and a Privacy Policy, store listings, and a pass on a real iPhone. Gates before the iPhone app reaches anyone outside development (external TestFlight or the App Store): the three Apple secrets set on the Worker, so Delete Account withdraws Apple's grant; and a pass on a real iPhone: first Apple sign-in sends the name and skips Name, a second gives the same account, a later Apple token still carries the email, Delete Account shows Apple's sheet and the app leaves Settings › Apple Account › Sign in with Apple, Google's first iPhone token is for the Web client, and adding each to the other and Switch work.
2. **Plus.**
3. **Coach**, the larger build: it's the first time one account reads another's data.

### Plus

AI works one level above the free recommendations. Up Next and each exercise's `Try` target stay on-device rules, offline and on the watch; AI sets the plan those rules carry out.

- **Build My Program:** from a goal, days a week, equipment and experience, it writes templates and a weekly schedule.
- **Weekly Review:** a **Weekly Review** card on Today for the week, from Sunday 18:00 (or its reminder's time, if that's earlier) until the next Sunday, once that week has a finished workout. It names what's off (`Hamstrings · Bench Press (Barbell) · Thursday`) or reads **On Track**, and goes once the review is done. Tapping it opens the week (`review`), in three pages with one body on them, which turns to what each is about and is lit for it:
  - **Your Week:** workouts against the plan, the streak, time and new bests with their change on the week before, and the body with everything the week trained; **Sets per Muscle** (each main muscle's working sets, helper work counting half, over the goal's 10–14, 6–10 or 4–8) and **Stalled** (lifts with no new best estimated one-rep max in their last three of at least four sessions over eight weeks, with their best and when).
  - **New Bests**, skipped without any: each lift's best set and how far past the old one it went.
  - **Next Week:** the planned days, with **Missed** on those not trained on this week or the week before; then the changes, below.
  - All of that is worked out on the phone (`src/lib/review.ts`, `src/db/recap.ts`). A muscle counts as off only when both what was done and what the schedule plans are out of range, so a missed day isn't read as a program that's too small. The plan is the weekly schedule's templates, or without a schedule, the templates the week's workouts came from.
  - Nothing off: **Done** marks it reviewed. Claude isn't asked and no request is used.
  - Something off: **Suggest Changes** (signed out, **Sign In to Review**) sends the facts, never the log itself, and Claude picks at most three changes: 1–2 sets more or fewer of an exercise in a template, a swap of a stalled lift for one of the same muscle, a new exercise (1–4 sets) for a muscle that's short, or a missed day moved to a rest day. Exercises it may bring in are from equipment used in the last twelve weeks, those the person knows first. When more is off than three changes can fix, what's furthest from its range comes first. Each has a one-line reason quoting the facts. Code drops any change that names what isn't there, takes an exercise under one set or past eight, swaps to another muscle, adds an exercise for a muscle that isn't short, or quotes a number the facts don't hold. The changes come one at a time, each with a button that makes it (**Add 2 sets**, **Swap**, **Move to Friday**) and **Keep as It Is**. After the last, those agreed to are written in one transaction (a swap clears the template's weights for that exercise, so it starts from its own last time) and marks the review done.
  - The facts and Claude's answer are kept on the phone for the week (`weekly_review`), so the review reads the same each time it's opened and a second look costs nothing.
- **AI Review** (`workout-review`): one finished workout, from **AI Review** under the figures on Workout Done, or on the workout in History. Claude is given its sets with their rests, what the template planned, each exercise's last four times and the workout's last eight; heart rate only if that's on (Privacy, below).
  - While Claude reads, the body stands over a list of the exercises, each coming in with what it did against last time (`+2.5 kg`, `−5 reps`, `Same`) and its muscles lit; under it, `Reading your 16 sets`, then `Comparing with your last 8 Push A`.
  - The review is two to four sentences in large type, coming in word by word (a tap shows them all) while the body shows what each is about: what happened in full ink, what to do next in the accent. Code refuses a review with a number the facts don't hold, checked by what it measures and which way it went.
  - Under it, for a workout from a template, **Next Push A**: at most three changes to an exercise's rest or sets, each a switch, on to begin with. **Save 2 Changes** writes them to the template; **Undo** is there until the page is closed. Nothing to change, and the button is **Done**.
  - Then the workout: a bar for each set where it fell in time, under its pulse when there's heart rate, and the exercises with their reps. Tapping one lights its bars.
  - It's kept on the phone (`workout_review`), never synced, and goes with its workout. Workout Done and History then show what it advised, which opens it.
- **From a Photo** (`photo`): the camera, or a photo from the library, of a gym's board, a page or a screenshot, from Build My Program's first card or the Workout tab's New menu. The photo is made at most 1,800 px and stripped of where and when it was taken. Claude copies what's written, as Paste a Program does, and says where on the photo each line is: each lights up in turn as the exercises are counted.
  - One workout shows its name, its rest and each exercise with the lifter doing it, the weight written or last used, and its sets. What Claude wasn't sure of shows that piece of the photo beside the two ways to read it. An exercise it couldn't match is **Choose Exercise**; tapping any row changes it. Then **Start Workout** or **Save Template** (only that while a workout is under way).
  - Several show each workout with its days, **Use as Weekly Schedule** (on when the photo names the days and there's no week planned yet) and **Save 4 Templates**, which writes a folder as Paste a Program does. Tapping one opens it to check.
  - A photo that can't be read, or has no workout in it, says so, offers **Take Another** or **Paste Text**, and uses nothing.
- **Apply:** every result is a proposal. A program shows its templates and schedule first, and nothing changes until **Apply**; a review asks about each change, and nothing changes until the last is answered.
- **Report:** under what Claude wrote on each result (a program, a review's changes, a pasted program, a photo; an AI Review's is in its ••• menu), a grey **Report** asks why: **Offensive or Inappropriate**, **Unsafe or Harmful** or **Something Else**. One tap sends the answer as the screen shows it, exercises by name, with the reason (`POST /ai/report`), and it then reads **Reported**. The server keeps it in `ai_report` for a person to read, the only answers it keeps, up to 20 an account a day; they go with the account. Both stores require that an AI's answers can be reported in the app. Claude can be turned off by hand for an account that misuses it (`account.ai_blocked_at`): its requests are then refused (403 `blocked`) and the app says **AI is turned off for this account.**
- **Allowance:** a build, a photo, a weekly review or an import is one request. Plus has 20 a calendar month (UTC) shared by those, and 30 AI Reviews counted apart, Coach 100, unlimited Coach 300; what's left at the month's end doesn't carry over. Only requests made with Plus count against its month. A request that gets no answer, or text that isn't a program, uses nothing. The app never says requests: it counts **AI Reviews**, or **programs, photos or weekly reviews**, and only where the number matters: the paywall's table and questions, Settings once 5 or fewer are left, and **No more this month** when none are.
- **Trying it:** every signed-in user gets one build, one photo, one AI Review, one weekly review and one import free. Any request of a kind, with Plus or without, uses that kind's free try. There's no timed trial.
- **Paywall** (`plus`, full screen, always dark): a feature whose free try is used opens it, and once Plus is bought or restored, **Welcome to Plus** lists the features with a line each on what they give (never a count) and when Plus renews, and offers to carry on (Build, Read Photo, AI Review, Suggest Changes, Read Program) or **Done**, back on the feature. Its top is what the person was doing: Build My Program says their days and goal over the program's days still to come, Weekly Review their week's facts over three changes to come, Paste a Program the first lines of their text; from Settings, the three features fanned out under **Your programming, handled.** Below come the other features, each pictured and told, **Everything free stays free** (Free beside Plus), and four questions. Pinned at the foot: the two plans, the year first and chosen (its price the largest, a month's share under it, its saving against twelve months), **Subscribe**, when it renews and at what price, and Terms of Use and the Privacy Policy. **Restore** sits at the top left, close at the top right. Prices are the store's, the App Store's or Google Play's, in the person's currency, never written into the app. With the month's used up, **No more this month** says how many Plus includes a month and when more come, instead. Where Plus can't be bought, the free try's end is said as before.
- **Words:** nothing in the app or on its site says Claude: it's AI. **Anthropic** is named only where people are asked for what it reads, on the sheet below, in Settings › **AI** and in the Privacy Policy, as the App Store's guideline 5.1.2 asks. When no answer comes it says what couldn't be done, then **The AI had a problem. This try didn’t count.**, or **No answer came back. Check your internet.**
- **Privacy:** before the first request a sheet says what Anthropic's AI reads: **Always Allow** remembers it, **Allow Once** asks again next time. For a workout with heart rate it has **Heart Rate**, off until turned on: the average, the highest and the pulse before each set. Both are in Settings › **AI** (`ai-settings`) and are forgotten on signing out. Only training data, and the text or photo given, is sent, with no name or email. Requests go from the app's own server to Anthropic's Claude, so no key is in the app and the allowance is counted on the server.
- **Model:** Claude Sonnet 5.5 at `medium` effort, asked again at `high` when its answer isn't a usable program (chosen 2026-12-14, over Opus 5.5 for margin and over Haiku 5.5 for quality; the eval and costs are in `docs/ai-cost.md`). About 3¢ a build.
- **Build My Program** opens from the Workout tab's New menu: From a Photo, **or**, under it, what the program is for, beside a lifter who trains for it, what there is to train with, Beginner to Advanced, and 2 to 6 days a week, then **Build a 4-Day Program**, which names the days chosen: the button is for the choices, as a photo needs none of them. The lifter goes from lift to lift, three reps each, through the goal's own with each thing that's switched on; switching one on, or a tap on the lifter, has them take it, and its name is lit while they hold it. The bar is loaded, and a dumbbell or a kettlebell is larger, by how long someone has trained. The days start at as many as are already planned, or 3. The proposal shows the program's name, the week Monday first, and each workout's exercises as sets × reps; Apply writes a folder named for the program with a template per workout, sets without weights so a workout starts them from last time, and replaces the weekly schedule. Signed out, the button reads Sign In to Build.

- **Paste a Program** opens from the Workout tab's New menu, beside Build My Program. The page is the pasted text, its first line as the title and lines without numbers as headings; one **Paste** button fills it (on iPhone the system's own, so iOS doesn't ask to allow pasting), **Clear** empties it and a tap edits it. **Read Program** (signed out, **Sign In to Read**) sends the text and the library's exercise names, and Claude copies the program into the app's form, never designing: each different workout once, from the first week of a longer program; each exercise matched to the library by what it is and lifters' shorthand (SA DB Row, BSS), or none; every set as written, warm-ups, drop sets and an AMRAP last set tagged, a rep range kept as its two ends and 12/10/8 as three sets; a weight only where one is written, a percentage of a max as no weight; rest only where written; supersets (A1/A2, SS) linked; and RPE, tempo and cues kept as the exercise's note. Claude writes groups of sets alike and code expands them. It's asked at high effort, about 4¢ an import. Weekdays only when the text names them. The proposal shows the name, then each workout's exercises with their working sets (`4 × 6–8`, or `12, 10, 8` when they differ) and, in grey, warm-ups, the superset and the note. What's to check is in the accent: an exercise not in the library (**Choose Exercise**, with the pasted name under it, opening the picker searched for it, Create at its end), a percentage (`80% · no weight`) or something Claude guessed (`Read as 3 × 10`). Any row can be tapped to choose another exercise. **Use as Weekly Schedule** is off unless turned on, and shows the week: the text's weekdays, or the workouts spread Monday first. **Apply** (until every exercise is chosen, **Choose 1 Exercise**, which opens the list for it) writes a folder named for the program with a template per workout, the weights written, and the weekly schedule only when that's on. Text that isn't a program says so and uses nothing. It counts as one request, with one free import.

Not in the first version: free-form chat, advice on form from video, nutrition, pasting a screenshot or PDF.

### Coach

- **Turning it on:** one switch in Profile, **I'm a Trainer**, reveals a Clients area. Anyone can turn it on; nothing is verified. A trainer still logs their own workouts and can be another trainer's client. It isn't asked in onboarding, and a lifter's app gains one row, **Join a Trainer**.
- **Joining:** the trainer shares a code or QR. The client enters it, sees what will be shared, and accepts. A client has one trainer at a time and can leave whenever they like. There's no directory of trainers.
- **A trainer can** see a client's workouts, history and progress, build templates and a weekly schedule and assign them, leave a note on a workout, and run Build My Program or a review for a client, edit the result and assign it, from the trainer's own allowance.
- **A trainer can't** edit what the client logged, or see water, steps or body weight unless the client shares them.
- **On the client's phone:** assigned templates sit among their own, marked as the trainer's. The client can't edit them, logs freely inside a workout, and keeps their own templates. The trainer's schedule replaces the client's Weekly Schedule while they're linked, so Up Next follows the trainer. A client who has Plus gets the review's advice, but it never changes a template the trainer assigned.
- **Notes** are read-only for the client: no replies.
- **Hearing about it:** a feed when the app opens. Push notifications come after the first version.
- **Parting:** the trainer loses access at once. The client keeps the assigned templates as their own, the schedule as an ordinary one, and the notes.

### Buying

- Buying or using either plan needs an account. Terms and the Privacy Policy are accepted at sign-in.
- Both stores require their own billing for a subscription that unlocks features in the app, a trainer's plan included, and each keeps 15%. StoreKit 2 on iPhone and Google Play Billing on Android, in one module (`modules/store`, Swift and Kotlin), with nothing between the app and the store. The server decides who has a plan, so one bought on one phone holds on every phone signed in to the account.
- **A purchase** carries the account's store token (`account.store_token`, a random UUID, never the account's id) as its `appAccountToken`. The phone hands the server only the transaction's id (`POST /plus/apple`); the server asks Apple's App Store Server API itself, production first and then the sandbox, where App Review's and TestFlight's purchases are, and keeps the subscription in `subscription` for the account the purchase named. It stays with that account: a transaction id proves nothing about who holds it, so a subscription never moves to another account (restoring it there says it belongs to another), and one naming no account, such as one from an offer code, goes to the first account to hand it over. The phone tells the App Store a purchase is delivered (`finish`) only once the server has it; until then StoreKit offers it again at each launch.
- **On Google Play** the store token is the purchase's obfuscated account id, and the phone hands over the purchase token (`POST /plus/google`). The server asks the Google Play Developer API (`subscriptionsv2`) itself, signed in as a service account, and keeps the subscription with `store` `google` and the token in `original_transaction_id`. It acknowledges the purchase once an account holds it, as Google refunds one not acknowledged within three days; the phone acknowledges it too as its `finish`, and passes on any not yet acknowledged when it comes to the front. A licence tester's purchase is the sandbox. Resubscribing outside the app makes a new purchase naming the one that ran out, and it goes to that one's account.
- **Keeping it current:** Apple's App Store Server Notifications (`POST /app-store/notifications`, accepted from Apple's 17.0.0.0/8 only) are each only a cue to ask Apple again. The server also asks once a day while a plan is active, for refunds and cancellations, and the moment it runs out when it was to renew, then hourly while Apple retries the charge. A grace period counts as active; a refund ends a plan at once. Google Play's real-time developer notifications come as Pub/Sub pushes to `POST /play/notifications`, taken only with Google's token for the push subscription's service account, and are likewise only a cue to ask Google. On Google Play a cancelled plan runs to its end; one on hold or paused gives nothing until it renews.
- **RevenueCat** shows the owner who subscribes, renews, cancels and is refunded, with revenue and churn charts. It only looks on (`server/src/revenuecat.ts`): there's no SDK in the app, the server alone decides who has Plus, and buying works the same when RevenueCat is down. Once an account holds a purchase, the server sends RevenueCat the store's own record of it (`POST /receipts`) under the store token, never a name, email or account id, and marks it in `subscription.revenuecat_at`. RevenueCat follows it with the store from there; Apple's notifications about it are passed on as they came, as Apple sends them to one address only. A daily run (`triggers` in `wrangler.jsonc`) sends what RevenueCat couldn't take. Deleting an account has RevenueCat delete it too: a trigger leaves its store token in `revenuecat_forget`, however the account goes, until RevenueCat has. Only accounts made from `REVENUECAT_SINCE` on are sent, as the Privacy Policy promises word in the app before a change to how information is used; those from before wait for that notice, which isn't built yet. The admin dashboard shows an account's RevenueCat ID, to find it there.
- **On the phone:** renewals, another device's purchases and a parent's approval come through StoreKit's updates and are handed over while signed in; signed out, they wait. **Restore** hands over what the Apple Account has, syncing with the App Store first only when it finds nothing. Settings shows Plus under the account on every phone signed in to it: **Your programming, handled.** with the three features ticked and when it renews or ends, or, once 5 or fewer are left this month, how many programs or reviews are left and when more come; and **Manage Subscription**, on the phone whose store sold the plan (on iPhone Apple's sheet, on Android Google Play's subscriptions page; closing it has the server ask Apple again, so a plan cancelled there shows at once, and the app asks the server again whenever it comes back to the front, as from the iPhone's own Settings, and as a plan's paid time ends with Settings open); without Plus, a card that opens the paywall, with the free tries left. A purchase asks the server for the store token at that moment, never from memory, so it can't name an account that was signed in before. Deleting an account doesn't cancel a plan, and the delete sheet says so wherever it's deleted from.
- **When a plan lapses nothing is deleted.** After Plus, what the AI built stays as ordinary templates and new requests stop. After Coach, every link stays, the trainer picks one client to keep active, the rest pause until the plan returns, and clients keep what was assigned.

### Later

A one-time purchase, push notifications, a web dashboard for trainers, a web checkout for Coach, translations, Apple's server-to-server notifications for Sign in with Apple (`consent-revoked`, `account-delete`), registered in the developer portal: a known gap against Apple's account-deletion guidance.

## Development

- **Name:** the app is Wellstead (first called Daily Goals, a name that was taken). Its identifiers keep the first name and stay as they are: the package and bundle ID `com.nivedin.dailygoals`, the `dailygoals://` scheme, the database file `dailygoals.db`, and the Worker `dailygoals-api` with its D1 database. Renaming the database file would leave everyone's data behind, and the package is what the signing key and Google sign-in are registered against.
- **iOS:** Xcode Simulator on the Mac. Running on a device, TestFlight, Sign in with Apple and the App Store all need the Apple Developer Program ($99/yr). The simulator shows Apple's button, and signs in with it only once an Apple ID is set up in it. Every build signs in to the live server, so testing sign-in there touches real accounts.
- **Android:** development build installed on the physical phone over USB (`npx expo run:android`, needs Android Studio).
- **Website:** `server/public/index.html`, one page the Worker serves at `/`, with its styles, script and images in `server/public/site/`. It keeps to the app's look: the accent's lights and grain on the opening and on the Your colour card, drawn by the app's own shader in WebGL (a CSS gradient where there is none), and the page and group colours below, light and dark. One phone stays in view while the chapters pass: it starts turned away and comes to face you, and its screen changes with the chapter (Today, Lift, Drink, Walk, Look back). The page turns to night from Walk to the Your colour card, where the eight accents can be picked and the card's lights and the phone's screen follow. With Reduce Motion nothing turns or drifts; without script the chapters read as a plain page. Nothing is loaded from elsewhere. The stores link to it.
- **Terms and Privacy Policy:** `server/public/terms.html` and `privacy.html`, which the Worker serves at `/terms` and `/privacy` and the stores link to. They're drafts until a lawyer has read them. A change is live once the server is deployed; change the date at the top with it.
- **Signing:** release builds of the phone and watch apps are signed with the app's own key. `keystore.properties` at the repo's root names it (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) and is never committed; without it a release is signed with the debug key. Google sign-in needs an Android OAuth client in Google Cloud for each key's SHA-1, so the debug key keeps its own for development builds.
- **Server:** `cd server && npm run dev` runs it locally with its own D1 and Durable Objects; `npm run deploy` applies D1 migrations and deploys. `API_URL` and `GOOGLE_WEB_CLIENT_ID` in `src/lib/account.ts`, and `GOOGLE_CLIENT_ID` in `server/wrangler.jsonc`, connect the two; sign-in stays hidden until they're set. `cd server && npm test` runs its tests on `node:sqlite`.
- **Migrations on the server:** `npm run deploy` migrates first, so for a moment the Worker before the change runs against the new schema: a migration must keep it working. Never rebuild a table others reference while it has rows without ending with `PRAGMA defer_foreign_keys = false;` and a test that `PRAGMA foreign_key_check` is empty. Rehearse against a local copy (`--local`), never `--remote`, and note a Time Travel point before deploying one (`npx wrangler d1 time-travel info dailygoals-accounts`, read-only; it always reads the live database and rejects `--remote`).
- **Sign in with Apple:** `ios.usesAppleSignIn` and the `expo-apple-authentication` plugin in `app.json` add the entitlement; the App ID needs the capability (EAS turns it on). The server needs a Sign in with Apple key: `npx wrangler secret put` `APPLE_TEAM_ID` (8G53AM9AZG), `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (the `.p8`'s text), and locally `server/.dev.vars`.
- **App Store billing:** in App Store Connect, the Paid Apps agreement (with banking and tax) must be active or StoreKit returns no products at all. One subscription group, Wellstead Plus, holds `dailygoals.plus.yearly` ($39.99) and `dailygoals.plus.monthly` ($5.99). The server asks Apple with an In-App Purchase key: `npx wrangler secret put` `APP_STORE_KEY` (the `.p8`'s text), `APP_STORE_KEY_ID` and `APP_STORE_ISSUER_ID`; without them buying says it's unavailable and nothing else changes. App Store Server Notifications (Version 2) go to `https://<the Worker>/app-store/notifications`, for production and the sandbox. Test on a development build with a sandbox Apple Account (Settings › Developer › Sandbox Apple Account, there after the first purchase attempt); sandbox renewals come in minutes.
- **Google Play billing:** in Play Console, a payments profile, then the two subscriptions with the same ids, each with one auto-renewing base plan (`yearly`, `monthly`); Play Console takes products only once a build with billing is on a track. In Google Cloud, the Google Play Developer API and a service account whose JSON key is the Worker's `PLAY_SERVICE_ACCOUNT` (`npx wrangler secret put`), invited in Play Console's Users and permissions with View financial data and Manage orders and subscriptions. Notifications: a Pub/Sub topic that `google-play-developer-notifications@system.gserviceaccount.com` may publish to, named in Play Console's monetization setup, and a push subscription to `https://<the Worker>/play/notifications` that authenticates as the same service account and never expires. Without the key buying says it's unavailable and nothing else changes. Test with licence testers on a build from a Play track or sideloaded with the same package; test renewals come every few minutes. The `dailygoals` emulator has no Play Store, so testing there needs a Google Play system image.
- **RevenueCat:** a project with the App Store app (its own In-App Purchase key) and the Play Store app (its own service account). Off in both: **Track new purchases from server-to-server notifications**, as the server names the account itself. Restore behaviour: **Keep with original App User ID**. The server needs `npx wrangler secret put` `REVENUECAT_KEY` (a secret API key) and `REVENUECAT_APPLE_URL` (the Apple Server Notification URL in the App Store app's settings); App Store Connect keeps pointing at the Worker. RevenueCat makes the Pub/Sub topic for Google Play, and the Worker's push subscription goes on that same topic. Set the key only once the Privacy Policy naming RevenueCat is live and both stores' privacy answers are updated.
- **AI reports:** read on the live database, newest first: `npx wrangler d1 execute dailygoals-accounts --remote --command "SELECT id, account_id, kind, reason, answer, created_at FROM ai_report ORDER BY created_at DESC LIMIT 20"`. Turning Claude off for an account sets `ai_blocked_at` (ms) on its `account` row; setting it back to NULL turns it on again.
- **Google on iPhone:** the iOS OAuth client for `com.nivedin.dailygoals` (team `8G53AM9AZG`) is set in `GOOGLE_IOS_CLIENT_ID` (`src/lib/account.ts`), and `app.json` passes its reversed form to `react-native-nitro-google-signin` as `iosUrlScheme`: the plugin adds the URL scheme Google's sheet returns through and the three modular-header pods GoogleSignIn needs. Google's iPhone token is for the Web client, which the server checks; confirm that with one real sign-in.

## Not in 1a

Everything listed under 1b, social features, a paywall, exercise images, and RIR (stored only as RPE).
