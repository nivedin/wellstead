This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npm run android             # build + install the Android development build, then serve it (first run ~6 min)
npx expo start              # serve JS to an already-installed development build
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
npm test                    # data-layer tests (real SQL on node:sqlite)
cd watch && ./gradlew testDebugUnitTest assembleRelease  # the Wear OS app's tests and APK
cd targets && swift test                                  # the Apple Watch app's model, logic and store tests, on the Mac
cd targets && xcodebuild test -scheme WellsteadWatchCore -destination 'platform=watchOS Simulator,name=Apple Watch Series 9 (41mm)'  # the same tests on a watch Simulator
cd server && npm test && npm run typecheck   # the sync server's tests (node:sqlite) and types; npm run dev serves it locally
```

Run tests, lint and typecheck before declaring any task done.

## Project

- Product and scope: `SPEC.md`.
- The app's name is Wellstead. Identifiers keep its first name, `dailygoals`, and must not be renamed: the package `com.nivedin.dailygoals`, the `dailygoals://` scheme, the database file `dailygoals.db`, and the Worker `dailygoals-api`.
- `src/db/` is the whole data layer: plain SQL over `expo-sqlite`, one file per area (`workouts`, `templates`, `exercises`, `settings`). Every function takes the database as its first argument, so tests run it against an in-memory `node:sqlite` database (`test-db.ts`).
- Schema changes go in a new entry in `src/db/migrations.ts`; never edit a shipped migration.
- Rows are soft-deleted (`deleted_at`) and keyed by UUID, and every write sets `updated_at`: sync keeps the newer row. Weights are stored in kg.
- `server/` is the Cloudflare Worker that signs in with Google and syncs, a separate npm package. `src/lib/sync-protocol.ts` defines what it and the phone exchange, and `src/db/sync.ts` is the phone's side. A new table that should sync needs `recordChanges` in its migration and an entry in `syncedTables`.
- `workout_heart` holds heart rate, which is health data: it never syncs (no `recordChanges`, not in `syncedTables`) and is never exported or logged. A soft delete of its workout removes it by trigger; hard deletes are handled in `sync.ts` (`endAccount` empties it, `dropCopies` moves it, `dropOrphanHearts` runs once a sync catches up and after a replace). `health_by_watch` is the same kind of local bookkeeping: workouts an Apple Watch saved to Apple Health itself, which `getHealthChanges` leaves out so the phone never writes them a second time. Never add an `AFTER DELETE` trigger: signing in deletes and re-inserts every workout. It's local bookkeeping like `health_change`, without `updated_at` or `deleted_at`, stored cleaned and clipped to the workout's times when read.
- Screens read with `useQuery` (`src/db/use-query.ts`), which re-runs when the database changes, once any open transaction is done: pass `tables` for a query that's costly, and use `useSettings()` and `useActiveWorkout()` for those two. There is no other state store.
- A write of more than one statement goes through `transaction` (`src/db/transaction.ts`), never `db.withTransactionAsync`: it queues them, as two at once on the one connection undo each other. It isn't re-entrant, so nothing called inside one may open another.
- `watch/` is the Wear OS app, a separate Gradle project in Kotlin, signed with the phone app's key so it can reach the phone. `src/lib/watch-sync.ts` defines what the two exchange, and `watch/.../Model.kt` must match it. That includes `WatchHeart`; `fixtures/watch-sync/watch-heart.json` is written by hand, the watch writes it back key for key and the phone takes it in. The watch measures heart rate in `HeartService`, a `health` foreground service, which Android lets start only while the app is in front: `Heart.start` does nothing unless `MainActivity` is resumed, and `onResume` calls it, so a workout begun from the phone or an alarm starts measuring when the app is opened. It uses the sensor directly, not the Health Services library (the owner's decision). Debug builds add `FakePhone`, which stands in for the phone on an emulator.
- `targets/watch/` is the Apple Watch app, in Swift, a target `@bacons/apple-targets` adds to the iPhone app at prebuild and ships inside it. It speaks the same documents: `targets/watch/Core/Model.swift` must match `src/lib/watch-sync.ts` too. `Core/` is Foundation only, a port of the Wear app's `Model.kt` and `Logic.kt`, and a change to one is made to the other. The exception is `Core/Envelope.swift`, the WatchConnectivity envelope (context keys, deflate, the `received` acknowledgement), which has no Wear twin: it is also built into the iPhone's `modules/watch-link/ios` pod through a symlink, so it keeps its path, stays Foundation only, and must compile on iOS too. Every time there is `Millis` (`Int64`), never `Int`, which is 32 bits on older watches. `App/Store.swift` (the twin of Wear's `Store.kt`) and `App/Files.swift` use no WatchKit, WatchConnectivity or SwiftUI, only Foundation, CryptoKit, Observation and os: the store reaches WatchConnectivity only through the `Publisher` protocol, which `App/Link.swift` implements, and HealthKit only through `Recorder`, which `App/Session.swift` implements: the workout session, its heart rate (`HeartState`, the last two minutes only, as Apple Health keeps the rest) and saving a workout finished on the watch to Apple Health, which sets `health_saved` on its document. Without a session, `App/Alarms.swift` says a rest's end and a stopwatch's by notification. `targets/Package.swift` builds `Core/` and those two files for their tests, in `targets/WatchCoreTests/`, on macOS 14 or later because the store uses Observation, and excludes the rest of the app by name, so a new file outside `Core/` goes in its `exclude` list; it sits outside `targets/watch/` because everything in that folder is built into the app. `Screens/` is SwiftUI, in the plan's accent (`Theme`, from the plan's `fill` and `text`), matching Wear's `Screens.kt` in behaviour and information. Debug builds add `Debug/FakePhone.swift`, which feeds the store files from the Mac through launch arguments, standing in for the phone on a Simulator, and `FakeScreen`, which opens a screen for screenshots.
- `modules/watch-link/` is the phone's end of both watch links, one Expo module: Kotlin on the Data Layer for Wear, Swift on WatchConnectivity for Apple Watch (`WatchLinkSession`, started from the app delegate). On iPhone each side's application context is its whole state, and the phone acknowledges a watch workout in `received` by the hash of the bytes it took in; `docs/apple-watch-plan.md` §B.2 and §B.4 hold the rules.
- `fixtures/watch-sync/` is what the phone and both watch apps are tested against: `phone.json`, which `src/db/watch.test.ts` writes; `watch-workout.json`, a watch's workout written by hand, which both watch apps write back key for key and the phone takes in; `watch-heart.json`, a watch's heart rate for one workout, likewise; and `logic-cases.json`, answers both watch apps' `Logic` must give. A change to what the apps exchange changes these files and all three test suites.
- Release builds of both apps are signed with the key `keystore.properties` names (`plugins/release-signing.js`, `watch/build.gradle.kts`). That file and the key stay out of git; without it a release falls back to the debug key, which Google sign-in rejects. Debug builds always use the debug key.
- Heart-rate red is `heart`, `heartText`, `heartHot` and `heartDeep` in `useColors()` (`heartColors`), the same for every accent and plain hex: never the accent, never `destructive`, and kept looking apart from every accent (`colors.test.ts` measures it; the watch's `HeartRed`, `HeartHot` and `HeartDeep` match). Inside Skia use `hex` and these, never `useColors()`'s other values, which on iOS are system colours Skia can't draw.
- Colors come from `useColors()` in `src/constants/theme.ts`. One accent at a time: the user picks it in Settings from `src/constants/accents.ts`, and burgundy is the default. Never hard-code an accent colour.
- A view that enters or exits does it with `fadeIn`, `fadeOut` or `riseIn` from `src/lib/motion.ts`, never Reanimated's `FadeIn` and the like bare: with Android's animations off those can leave the view invisible. Anything that moves instead needs a `useReducedMotion()` branch that fades.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
