<p align="center">
  <img src="docs/images/hero.jpg" alt="Wellstead: an active workout, Today and Profile on three phones over a burgundy gradient" width="100%">
</p>

<h1 align="center">Wellstead</h1>

<p align="center">
  <b>Lift, drink, walk. See today at a glance.</b><br>
  A workout log, a water tracker and a step counter, sharing one quiet screen.
</p>

<p align="center">
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-8C1D40?logo=expo&logoColor=white">
  <img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-8C1D40?logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-8C1D40?logo=typescript&logoColor=white">
  <img alt="Works offline" src="https://img.shields.io/badge/data-offline--first-8C1D40">
</p>

---

Most fitness apps want to be your whole life. Wellstead wants about ten seconds of it.

Open it in the morning and it tells you three things: whether you've trained, how much you've drunk, and how far you've walked. One tap logs a glass of water. One more starts the workout you're due for. Everything else stays out of the way until you go looking for it.

It's built to be obvious on sight: no tooltips, no explanations under every button. Each screen has one job, and a single accent colour carries the whole app.

## First run

<p align="center">
  <img src="docs/images/onboarding-welcome.png" width="260" alt="The welcome step: Small goals, every day, over the app's ring and dumbbell on the accent gradient">
  &nbsp;
  <img src="docs/images/onboarding-weight.png" width="260" alt="The weight step: 70.0 kg inside the ring, above a ruler under a needle">
  &nbsp;
  <img src="docs/images/onboarding-slide.png" width="260" alt="The colour step with Slide to start halfway, the big ring closing with it">
</p>

Five short steps, shown once: a welcome, your name, your weight, your goals and a colour. Every one can be passed untouched. The accent's gradient fills the whole screen, and the app's mark sits in the middle of it, filled with your answers: your initial as you type, your weight as the ruler slides under its needle, the weekly sets your training goal sets. Picking a colour repaints the whole screen.

It opens out of the splash screen: the lights come up around the mark, and the mark grows into the page. The last step ends in **Slide to start**. The app's ring rolls along a ridged track with a haptic at each ridge, firmer toward the end, and the big ring above closes with it as it lands. Then the page gathers back into the mark, and Today comes up through it.

## Today

<p align="center">
  <img src="docs/images/today.png" width="300" alt="Today in light mode">
  &nbsp;&nbsp;
  <img src="docs/images/today-dark.png" width="300" alt="Today in dark mode">
</p>

The first tab greets you by name and the time of day. Below the greeting is a single white **+ Glass** button; hold it for other amounts.

- **Workout** shows whether you trained today and how many times this week. **Up Next** is the template you're due for: today's plan if you've set a weekly schedule, otherwise the one your recovery, weekly sets and rotation point to, with a word on why. While a workout is running, it floats above the tab bar instead.
- **Water** is a ring toward today's goal, beside the last seven days.
- **Steps** is the same ring and week, read from Health Connect or Apple Health.
- **Body Weight** shows your latest weight and its change over 30 days.

Tap a card to open its page. Pull down to refresh steps.

## Training

<p align="center">
  <img src="docs/images/workout.png" width="260" alt="The Workout tab: a swipeable row of templates">
  &nbsp;
  <img src="docs/images/active-workout.png" width="260" alt="A workout in progress with the rest timer running">
  &nbsp;
  <img src="docs/images/workout-detail.png" width="260" alt="A finished workout's detail page">
</p>

The workout log is the heart of the app, and it's built to be fast with chalk on your hands.

- **Templates** sit in a swipeable row, grouped into folders. Tap one to see what's in it and start, or start empty.
- **A running workout stays at the bottom of every screen**, with its clock, and turns into the rest timer while you rest, so it's one tap away from anywhere in the app.
- **Your session stays in view.** Time, volume and sets done are pinned at the top while you log.
- **Every set shows what you did last time**, so you never have to scroll back through history.
- **The rest timer starts itself** when you tick a set. Nudge it ±15 s or skip it, and get a notification when it ends if the phone is in your pocket. The workout is on the lock screen the whole time, where you can log the set and time the rest without opening the app.
- **Every exercise suggests your next target.** `Try 62.5 kg × 8 · Ease back` under the next set fills it with one tap. It's worked out on your phone from what you've lifted and your Training Goal, and only suggests weights you can really load.
- **Widgets** on iPhone and Android: **Today** starts your workout with one tap and says what tomorrow is, **This Week** shows your workouts and steps day by day, **Streak** your weeks in a row, and **Protein** and **Water** log more there and then.
- **A Galaxy Watch app** logs a workout with no phone nearby. Turn the bezel to set the weight and reps, tick the set, and rest starts itself and buzzes when it ends. Nearby, the watch and phone share one workout; away from the phone, it syncs when you're back. Your last 20 workouts are on the watch too.
- **A weekly schedule** plans a template or rest for each day, and Up Next follows it.
- **Records show up live.** A set that beats every earlier workout gets a PR pill while you're still in the session.
- **Nothing is lost.** The workout in progress is saved to the database as you go, so a killed app reopens exactly where you left off.
- **History** lives on the Workout tab, under the templates. Each finished workout has its own page with time, volume, muscle split and every set.
- Weight × reps, bodyweight (± added weight) and timed sets, plus warm-up, drop and failure tags, supersets, RPE and notes.

Each exercise has a **Progress** view: estimated 1RM, heaviest weight or volume as a Skia bar chart you can scrub, with gold, silver and bronze for your three best sessions.

## Interval timer

<p align="center">
  <img src="docs/images/interval.png" width="260" alt="The interval timer: a ring counting down the work phase, round 1 of 8">
</p>

Work, rest and rounds, from the **+** menu on the Workout tab. Each change beeps and buzzes, and it keeps running in the background. It stands alone: nothing is logged.

## Water and steps

<p align="center">
  <img src="docs/images/water.png" width="300" alt="The Water page: a large ring, + Glass, and today's drinks">
  &nbsp;&nbsp;
  <img src="docs/images/steps-dark.png" width="300" alt="The Steps page in dark mode">
</p>

Each has a page of its own: a large ring for today, your average and days at goal for the last week, and a month of daily totals with a check on every day you made it.

- **Water** lists every drink with its time. Swipe one away to delete it.
- **Reminders** come after two hours without a glass, only between 9:00 and 21:00, and stop once you've hit the day's goal.
- **Steps** are only read, never written. The app asks Health Connect (Android) or Apple Health (iOS) for each day's total, which already merges your phone's and your watch's counts. Connect or disconnect it any time in Settings.

## Profile

<p align="center">
  <img src="docs/images/profile.png" width="260" alt="Profile: workouts, week streak, hours and a weekly chart">
  &nbsp;
  <img src="docs/images/calendar.png" width="260" alt="A calendar of workouts with a streak and rest days">
  &nbsp;
  <img src="docs/images/body-weight.png" width="260" alt="The Body Weight page with a 90-day line">
</p>

Your long view, one tap from the top of either tab, worked out from finished workouts.

- **Stats:** total workouts, your week streak, hours trained, and a chart of duration, volume or reps by week.
- **Calendar:** every month, with each workout day marked, your streak and your rest days.
- **Body Weight:** a wheel to log today's weight, the 30-day change, and the last 90 days as a line.

## Your colour

<p align="center">
  <img src="docs/images/accent-today.png" width="300" alt="Today with the teal accent">
  &nbsp;&nbsp;
  <img src="docs/images/accent-settings.png" width="300" alt="Settings with eight accent swatches">
</p>

Pick from eighteen accents in Settings: twelve plain ones round the colour wheel, and six that run from one colour to another. The choice applies at once to everything that's lit: muscles, tabs, charts and widgets.

## Your data stays yours

The app needs no account. Workouts, water, body weight and settings live in a SQLite database on the phone, and everything works offline. Signing in with Google is optional: it keeps a copy on the app's server, so a new phone or a second one has it all, and deleting the account removes that copy. Steps are read from the platform's health store and never sent to the server.

To take your data elsewhere, **Export CSV** writes every workout in Hevy's format. To bring it in, **Import** reads Hevy, Strong, FitNotes, Fitbod, Lyfta, StrongLifts and GymRun exports, matches the columns of any other CSV, and shows you what it found before anything is written.

## Built with

| | |
|---|---|
| **App** | [Expo](https://expo.dev) SDK 58, React Native 0.88, React 19 with the React Compiler, TypeScript |
| **Navigation** | Expo Router with typed routes, native tabs on iOS and a custom tab bar on Android |
| **Data** | `expo-sqlite` with plain SQL and versioned migrations. SQLite is the only state store. |
| **Motion and drawing** | Reanimated 4, React Native Skia (rings, charts, grainy gradients), FlashList v2 |
| **Health** | `react-native-health-connect` on Android, `@kingstinct/react-native-healthkit` on iOS |
| **Platform** | `expo-haptics`, `expo-notifications`, `expo-audio`, a local Expo module for Android's lock-screen timer, SF Symbols on iOS, Material Symbols on Android |

## Running it

Wellstead uses native modules, so it runs as a [development build](https://docs.expo.dev/develop/development-builds/introduction/), not in Expo Go.

```bash
npm install

npm run android     # build, install and serve on an emulator or a USB-connected phone
npm run ios         # build and run in the iOS Simulator
```

- **Android** needs Android Studio and an emulator or a phone running Android 10 or later. Steps come from Health Connect, which is built into Android 14 and later and a Play Store install before that. Grant access from the Today tab. On a Galaxy Watch, turn on Health Connect sync in Samsung Health.
- **iOS** needs Xcode 26.4 or later, which needs macOS 15.6 or later. The Simulator's Health app can add sample steps.

Checks:

```bash
npm test            # data-layer tests: real SQL on node:sqlite
npm run typecheck
npm run lint
```

## Project layout

```
src/
  app/          screens: one file per route (Expo Router)
    (tabs)/     Today (with Water and Steps), Workout (with History) and Profile
  components/   shared UI: rings, bars, cards, sheets, the rest bar
  constants/    theme and accent colours
  db/           the whole data layer: plain SQL, one file per area, plus migrations
  lib/          pure logic: days, units, reminders, Up Next, recommendations, steps, training stats
modules/        native code of our own: the widgets and the workout on the lock screen, the watch link, sounds, voice, the stores
targets/        the iPhone's widgets and the Apple Watch app, in Swift
plugins/        Expo config plugins
server/         the Cloudflare Worker that signs in with Google and syncs
watch/          the Wear OS app, in Kotlin
SPEC.md         what the app does, screen by screen
```

Every database function takes the database as its first argument, so the tests run the same SQL against an in-memory database.

## Roadmap

| | |
|---|---|
| ✅ **Phase 1a** | Workout logging, templates, rest timer, history, progress, import and export |
| ✅ **Phase 2** | Today, water and reminders, steps from Health Connect and Apple Health. |
| ✅ **Phase 1b** | Body weight, weekly schedule, interval timer, Android lock-screen timer, Profile, onboarding, accent colours |
| ✅ **Since** | Sign-in with Google and sync, widgets and the workout on the lock screen, the Galaxy Watch app |

The full specification, decisions included, is in [SPEC.md](SPEC.md).

---

<p align="center">
  <sub>Made with care, one rep and one glass at a time.</sub>
</p>
