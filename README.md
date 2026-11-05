<p align="center">
  <img src="docs/images/hero.jpg" alt="dailygoals: Today, an active workout and Steps on three phones over a burgundy gradient" width="100%">
</p>

<h1 align="center">dailygoals</h1>

<p align="center">
  <b>Lift, drink, walk. See today at a glance.</b><br>
  A workout log, a water tracker and a step counter, sharing one quiet screen.
</p>

<p align="center">
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-8C1D40?logo=expo&logoColor=white">
  <img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-8C1D40?logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-8C1D40?logo=typescript&logoColor=white">
  <img alt="Data stays on the device" src="https://img.shields.io/badge/data-on--device-8C1D40">
</p>

---

Most fitness apps want to be your whole life. dailygoals wants about ten seconds of it.

Open it in the morning and it tells you three things: whether you've trained, how much you've drunk, and how far you've walked. One tap logs a glass of water. One more starts the workout you're due for. Everything else stays out of the way until you go looking for it.

It's built to be obvious on sight: no onboarding, no tooltips, no explanations under every button. Each screen has one job, and burgundy is the only accent colour.

## Today

<p align="center">
  <img src="docs/images/today.png" width="300" alt="Today in light mode">
  &nbsp;&nbsp;
  <img src="docs/images/today-dark.png" width="300" alt="Today in dark mode">
</p>

The first tab greets you by the time of day. Below the greeting is a single white **+ Glass** button; hold it for other amounts.

- **Workout** shows whether you trained today and how many times this week. **Up Next** is the template you're due for: of those you've used in the last four weeks, the one you did longest ago. While a workout is running, the card turns into its clock with **Resume**.
- **Water** is a ring toward today's goal, beside the last seven days.
- **Steps** is the same ring and week, read from Health Connect or Apple Health.

Tap a card to open its page. Pull down to refresh steps.

## Training

<p align="center">
  <img src="docs/images/workout.png" width="260" alt="The Workout tab: a deck of templates">
  &nbsp;
  <img src="docs/images/active-workout.png" width="260" alt="A workout in progress with the rest timer running">
  &nbsp;
  <img src="docs/images/workout-detail.png" width="260" alt="A finished workout's detail page">
</p>

The workout log is the heart of the app, and it's built to be fast with chalk on your hands.

- **Templates** sit in a swipeable deck, grouped into folders. Start one, or start empty.
- **Every set shows what you did last time**, so you never have to scroll back through history.
- **The rest timer starts itself** when you tick a set. Nudge it ±15 s or skip it, and get a notification when it ends if the phone is in your pocket.
- **Records show up live.** A set that beats every earlier workout gets a PR pill while you're still in the session.
- **Nothing is lost.** The workout in progress is saved to the database as you go, so a killed app reopens exactly where you left off.
- **History** lives on the Workout tab, under the templates. Each finished workout has its own page with time, volume, muscle split and every set.
- Weight × reps, bodyweight (± added weight) and timed sets, plus warm-up, drop and failure tags, supersets, RPE and notes.

Each exercise has a **Progress** view: estimated 1RM, heaviest weight or volume as a Skia bar chart you can scrub, with gold, silver and bronze for your three best sessions.

## Water and steps

<p align="center">
  <img src="docs/images/water.png" width="300" alt="The Water page: a large ring, + Glass, and today's drinks">
  &nbsp;&nbsp;
  <img src="docs/images/steps-dark.png" width="300" alt="The Steps page in dark mode">
</p>

Each has a page of its own: a large ring for today, your average and days at goal for the last week, and a month of daily totals with a check on every day you made it.

- **Water** lists every drink with its time. Swipe one away to delete it.
- **Reminders** come after two hours without a glass, only between 9:00 and 21:00, and stop once you've hit the day's goal.
- **Steps** are only read, never written. The app asks Health Connect (Android) or Apple Health (iOS) for each day's total, which already merges your phone's and your watch's counts.

## Your data stays yours

There's no account and no server. Workouts, water and settings live in a SQLite database on the phone, and steps are read fresh from the platform's health store each time, never copied.

To take your data elsewhere, **Export CSV** writes every workout in Hevy's format. To bring it in, **Import** reads Hevy and Strong exports and shows you what it found before anything is written.

## Built with

| | |
|---|---|
| **App** | [Expo](https://expo.dev) SDK 58, React Native 0.88, React 19 with the React Compiler, TypeScript |
| **Navigation** | Expo Router with typed routes and native tabs |
| **Data** | `expo-sqlite` with plain SQL and versioned migrations. SQLite is the only state store. |
| **Motion and drawing** | Reanimated 4, React Native Skia (rings, charts, grainy gradients), FlashList v2 |
| **Health** | `react-native-health-connect` on Android, `@kingstinct/react-native-healthkit` on iOS |
| **Platform** | `expo-haptics`, `expo-notifications`, SF Symbols on iOS, Material Symbols on Android |

## Running it

dailygoals uses native modules, so it runs as a [development build](https://docs.expo.dev/develop/development-builds/introduction/), not in Expo Go.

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
    (tabs)/     Today (with its Water and Steps pages) and Workout (with History)
  components/   shared UI: rings, bars, cards, sheets, the rest bar
  db/           the whole data layer: plain SQL, one file per area, plus migrations
  lib/          pure logic: days, units, reminders, Up Next, steps
plugins/        Expo config plugins
SPEC.md         what the app does, screen by screen
```

Every database function takes the database as its first argument, so the tests run the same SQL against an in-memory database.

## Roadmap

| | |
|---|---|
| ✅ **Phase 1a** | Workout logging, templates, rest timer, history, progress, import and export |
| ✅ **Phase 2** | Today, water and reminders, steps from Health Connect. Apple Health is written and waiting for its Simulator check. |
| ◻️ **Phase 1b** | Lock-screen timer, interval timer, body weight, weekly schedule, sign-in and backup |

The full specification, decisions included, is in [SPEC.md](SPEC.md).

---

<p align="center">
  <sub>Made with care, one rep and one glass at a time.</sub>
</p>
