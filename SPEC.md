# dailygoals

The fastest way to log a workout, and later, the rest of your daily goals.

## Phases

| Phase | Scope |
|---|---|
| **1a** | Workout logging, templates, rest timer, history. On-device only. |
| 1b | Live Activity / lock-screen timer, interval timer, PRs, charts, body weight, weekly schedule, sign-in backup. |
| 2+ | Water intake, steps (Apple Health, Health Connect, Samsung). |

This document specifies **1a**.

## 1a features

- Start an empty workout, or start from a template
- Templates in folders; save a finished workout as a template
- Built-in exercise library (text only) plus custom exercises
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
- `expo-sqlite` with plain SQL and versioned migrations (`PRAGMA user_version`). Same dialect as Cloudflare D1, which keeps 1b sync simple.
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

setting            key, value          (unit, default_rest_seconds)
```

- **Active workout:** the single `workout` with `ended_at` null.
- **Previous values:** the matching set (same exercise, same tag, same position among sets with that tag) from the most recent finished workout that included the exercise.
- **Superset:** exercises in a workout or template that share a `superset_id`.
- **Rest timer:** stored as an end timestamp, not a countdown. It survives backgrounding, and the notification is scheduled for that timestamp.

## Screens

Tabs: **Workout · History · Exercises**. Tabs keep their own stacks and never animate between each other.

| Route | Presentation | Content |
|---|---|---|
| `(tabs)/index` | tab root | Start empty workout; templates grouped by folder; settings in header |
| `(tabs)/history/index` | tab root | Finished workouts grouped by month |
| `(tabs)/history/[id]` | push | Workout detail, edit, save as template |
| `(tabs)/exercises/index` | tab root | Search, filter by muscle/equipment, add custom |
| `(tabs)/exercises/[id]` | push | Exercise history |
| `workout` | modal, swipe down to minimize | Active workout |
| `workout-finish` | replace (one-way) | Summary → lands on history detail |
| `exercise-picker` | form sheet | Search + multi-select; used by workout and template editor |
| `template/[id]` | modal, Cancel/Done | Create/edit template |
| `settings` | modal | Units, default rest |

While a workout is active and minimized, the Workout tab replaces "Start Empty Workout" with a card showing its name and elapsed time; tapping it reopens the workout.

### Active workout

- Header: workout name, elapsed time, Finish
- Per exercise: name (menu: superset, note, rest time, replace, remove), then a set table:
  `Set · Previous · kg · Reps · ✓` (duration exercises show `Time` instead of `kg · Reps`)
- The set number is tappable to tag the set (W / D / F). RPE goes in the set's menu and shows as a chip on the row.
- Checking a set starts the rest timer. A bar pinned at the bottom shows −15 · time · +15 · Skip.
- Finishing with unchecked sets asks via an action sheet: discard them or keep logging.

## Look

- Follows the system light/dark setting. One neutral grey family, plus one accent color.
- Accent: burgundy.
  - Light: `#8C1D40` (8.9:1 on white; white text on it passes)
  - Dark: `#E0607E` for text and icons (6.1:1 on black). Filled buttons stay `#8C1D40` with white text.
- Platform type ramp, tabular numerals for every number, continuous corners.
- Shape rule: buttons are pills, groups 12, inputs 8.

## Development

- **iOS:** Xcode Simulator on the Mac. Running on a device, TestFlight, Sign in with Apple and the App Store all need the Apple Developer Program ($99/yr). It isn't needed for 1a; it is needed before 1b's sign-in and any iOS release.
- **Android:** development build installed on the physical phone over USB (`npx expo run:android`, needs Android Studio).

## Not in 1a

Everything listed under 1b, social features, a paywall, exercise images, and RIR (stored only as RPE).
