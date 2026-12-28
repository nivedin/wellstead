# Wellstead for Apple Watch: critique and corrected plan

This is a plan only, and I changed nothing in the repo. I checked the claims against:
- the repo at `947d943`;
- the `@bacons/apple-targets` 5.0.0 build sources and the generated pbxproj from the scratchpad dry run;
- `node_modules/expo-modules-autolinking` (SDK 58.0.23);
- Apple's documentation JSON, for `isReachable`, `updateApplicationContext`, `sendMessage`, `receivedApplicationContext`, `sessionDidDeactivate`, `requestAuthorization`, `HKWorkoutSession`, `handleActiveWorkoutRecovery` and `discardWorkout`;
- the apple-targets issue tracker;
- this Mac's toolchain: Xcode 27.2, with iOS 27.2 and watchOS 27.2 runtimes, and Series 9 41/45 mm watch device types present.

## A. Critique: what was wrong or missing

### Wrong or unproven claims

1. **The watch Info.plist is missing `WKApplication = true`.**
   - The plugin writes an empty `<dict/>`, and nothing in 5.0.0 sets `WKApplication`. I grepped the build and the dry-run pbxproj.
   - A single-target watch app without it fails to install, both on the Simulator and on device, with "neither WKApplication nor WKWatchKitApp". App Store validation also rejects it ([forum 812552](https://developer.apple.com/forums/thread/812552), [forum 796860](https://developer.apple.com/forums/thread/796860)).
   - Fix: add it to the hand-written `targets/watch/Info.plist`.
2. **The plan said to copy the module config from `expo-widgets`, but that file has no `appDelegateSubscribers`.**
   - The key does exist in SDK 58: `ExpoModuleConfig.js:137`, used by `expo-linking` and `expo-notifications`. Copy its shape from `node_modules/expo-linking/expo-module.config.json` instead.
3. **Hashing with Swift's `hashValue`/`Hasher` would break after a relaunch.** `forgotten[id] = hash(json)` was persisted across launches, but those hashes are seeded randomly per process. Use SHA-256 (CryptoKit), and encode the watch's documents with `.sortedKeys` so the same document always gives the same bytes.
4. **`xcodebuild build -sdk watchos` doesn't catch the 32-bit `Int` overflow.**
   - Decoding epoch milliseconds into `Int` compiles fine and only throws at runtime on arm64_32.
   - Fix: type every `*_at` as `Millis = Int64`, and add a compile-time assertion in the tests, e.g. `let _: Int64 = w.started_at`, for each field.
   - Xcode 26 and later build both arm64 and arm64_32. Series 4 to 8 and SE run arm64_32, and watchOS 10 supports Series 4 and later.
5. **`LogicTest.kt` has 61 `@Test` cases, not 62.**
6. **Installing on the Simulator isn't automatic.** Running the iPhone scheme doesn't push the watch app to the paired watch Simulator. Install it with `xcrun simctl install <watch-udid> …/Wellstead.app/Watch/WellsteadWatch.app`, or run the `WellsteadWatch` scheme. On a real watch, Developer Mode must be on.
7. **The build number only reaches the watch target when prebuild creates it.**
   - It comes from `ios.buildNumber` (with-widget.js:254). Apple-targets issue [#147](https://github.com/EvanBacon/expo-apple-targets/issues/147) (CFBundleVersion mismatch for the watch, still open) shows this is fragile.
   - Fix: release builds always run `prebuild --clean`, and a script compares `CFBundleVersion` and `CFBundleShortVersionString` of the watch and the iPhone app in the archive.

### WatchConnectivity problems the plan missed or got wrong

8. **A relaunched phone would send a context without the plan.**
   - `updateApplicationContext` replaces the whole dictionary. After a relaunch the module's memory is empty, and while a workout runs `WatchSync` publishes the workout but not the plan (`plan` is null while one is active).
   - Fix: always merge new keys into the last context sent. *As built (Phase 2):* the phone keeps its own copy in `Application Support/watch-link-context.plist` and merges into that, because Apple doesn't document that `WCSession.applicationContext` survives a relaunch, and it is per watch ("the paired and active device"), so it can't seed a newly switched-to watch.
   - The watch must also read a missing key as "unchanged". A present `workout` holding the JSON `null` means "ended".
9. **Calling `updateApplicationContext` or `sendMessage` before activation finishes is a programmer error** (Apple docs). JS can call `publishPlan` before `activationDidCompleteWith` arrives.
   - Fix: keep calls pending until activation completes.
   - `pendingWorkouts()` must also wait for activation, because `receivedApplicationContext` is empty before it.
10. **Watch switching isn't handled.** iOS must implement `sessionDidBecomeInactive` and `sessionDidDeactivate`, and call `activate()` again in the latter (Apple: "You must implement this method to support quick switching").
11. **Background delivery to the watch isn't handled.** The system may wake the watch app with a `WKWatchConnectivityRefreshBackgroundTask`. The app has to keep it and complete it only once `session.hasContentPending == false`. The plan had no `handle(_ backgroundTasks:)`.
12. **A context that arrived while the watch app wasn't running is read nowhere.**
    - At startup, Store must read `receivedApplicationContext` after activation. This is the Wear `refresh()` reading items on init.
    - Also keep `plan.json` on disk, so the theme and Home survive a context that lacks the plan.
13. **Ended workouts leak on the watch. This is the biggest sync gap.**
    - The plan released an ended workout only when `taken_in` lists it.
    - But `applyWatchWorkout` returns true for a discarded workout the phone never had (no row). That id is never in `taken_in`, which only lists rows with `ended_at` or `deleted_at`, the newest 100 by `started_at`.
    - On Wear this can't leak: the file goes when the Data Layer accepts the put, and the phone's `deleteDataItems` removes the item.
    - On iOS, such a workout would stay in `ended/` and in every watch context forever.
    - Fix: an iOS-only envelope key `received: {id: sha256}` in the phone's context, filled by `forgetWorkout`. The watch releases `ended/<id>.json` when `received[id]` matches the hash of its bytes, or the id is in `taken_in`.
    - The JSON documents don't change, so there's no `WATCH_VERSION` bump and no Android change.
14. **The phone-side disk inbox isn't needed.**
    - The watch's context is its whole state, and `receivedApplicationContext` persists, so `pendingWorkouts()` = that context's `workouts` minus those in `received` with a matching hash.
    - This also drops stale running-workout documents once the watch stops listing them. A disk inbox could keep an old running copy forever, because `applyWatchWorkout` returns false for running workouts.
    - *Settled at the Phase 2 gate:* `receivedApplicationContext` survived relaunches of the phone alone, the watch alone, and both, so there is no inbox.
15. **The phone's `isReachable` is the wrong check.** On iOS it is true only while the watch app is running (Apple docs). On the watch it is true when the phone is in range and the watch app is frontmost or in a workout session. The Sync button logic must test `isReachable` on the watch only.
16. **The payload size is undocumented.**
    - `WCErrorCodePayloadTooLarge` (7009) exists, and community reports put the message limit around 64 KB. There is no official figure for the application context.
    - Fix: add a TS test that builds a heavy plan (30 templates, 20 history entries × 8 exercises × 5 sets), deflates it with node `zlib`, and asserts it stays under a 48 KB budget.
    - Fallback: `transferFile` for the plan. It is device-only and has no Simulator coverage, so it is a Phase 6 risk.
17. **Delegate callbacks arrive on a background queue.** The watch's `@Observable` Store needs `@MainActor` hops. The plugin sets `SWIFT_VERSION 5.0`, so strict concurrency won't block the build, but data races will still happen.
18. **iOS waking the app for Sync is less certain than the plan said.** It is documented ("wakes up the corresponding iOS app in the background"). Whether it does so after the user force-quits the app is undocumented, and so is whether the React tree mounts `WatchSync` in a background launch. Keep this as a Phase 4 check, and keep the "Open Wellstead on your phone" path.

### HealthKit and the workout session

19. **The authorization claim is right.** On watchOS 6 and later, `requestAuthorization` shows the sheet on the watch. The phone doesn't need `handleAuthorizationForExtension`.
    - The watch target needs its own `NSHealthShareUsageDescription` and `NSHealthUpdateUsageDescription`, or it crashes.
    - It also needs the `com.apple.developer.healthkit` entitlement, through `entitlements` in `expo-target.config.js`; the plugin writes `generated.entitlements` into `ios/`, which is CNG-safe.
20. **The usage strings have to be honest.**
    - Starting the session needs share permission for workouts. In v1 the workout is discarded, so the update string should say: "Keeps your workout running on your watch. Your iPhone saves finished workouts to Apple Health."
    - Apple says every workout session generates high-frequency heart rate samples. So the SPEC wording must be "Wellstead doesn't save heart rate", not "never saved".
21. **Another option the plan didn't mention:** iOS 17 / watchOS 10 workout mirroring (`startMirroringToCompanionDevice`) is a live channel during a session. It isn't for v1, because it works only while a session runs, needs a workout background mode on the iPhone, and doesn't cover the offline case. I'm recording it so nobody adds it by accident.

### App Review and shipping

22. **App Review:**
    - The HealthKit use has to show in the UI and the description, as on the phone (guideline 2.5.1).
    - `workout-processing` may only be used during real workouts.
    - The watch's heart rate stays on the device, so the privacy label changes only if something leaves it.
    - Every iPhone build that contains the watch target needs Apple Watch screenshots.
23. **iPad installs:** an iPhone-only app can still install on iPad. A forum report shows an install failure caused by the embedded watch app (missing `MinimumOSVersion~ipad`). Run a one-off install of the Release build on an iPad Simulator in Phase 6.
24. **Fixture paths:** moving the fixtures changes `watch.test.ts` line 554 and the Wear Gradle test resources together, in one commit.
25. **Effort:** the plan had no estimate. The port is about 2.5–3k lines of Swift: Screens.kt is 1218 lines, Logic 368, Store 305, Model 261. Add a native module of about 300 lines. See the phases for estimates.

## B. Corrected plan

### 0. Your question: is it in the main repo, and does it work like Android?

Yes, it lives in the main repo. Using it feels like the Wear app, but it's built and installed differently.

**What's the same as Android:**
- It's its own native app: Swift and SwiftUI, where Wear is Kotlin and Compose.
- It has its own folder, `targets/watch/`, and its own tests.
- It exchanges the same JSON documents from `src/lib/watch-sync.ts`.
- The phone's `WatchSync`, `src/db/watch.ts` and the protocol are shared unchanged.

**What's different:**
- **It's a target inside the iPhone app's Xcode project,** not a separate Gradle project. Because `ios/` is generated, `npx expo prebuild` adds the target from a config plugin, using the Swift files committed in `targets/watch/`.
- **It ships inside the iPhone app,** at `Wellstead.app/Watch/WellsteadWatch.app`. One build makes both. Installing the iPhone app offers the watch app on the paired watch (automatically, or under Available Apps in the iPhone's Watch app). TestFlight and the App Store ship both together.
- **The link comes from bundle ids,** not package name plus signing key. The watch id starts with the phone's, and `WKCompanionAppBundleIdentifier` names the phone app.
- **The transport is WatchConnectivity,** not the Data Layer.
- **The Simulator needs its own install step.** On the Simulator you install the watch app with `simctl` or its own scheme.

### 1. Repo layout

```
app.json                  + ios.appleTeamId "8G53AM9AZG", ios.buildNumber "1",
                          + plugin "@bacons/apple-targets" (exact 5.0.0; npm, since the repo uses package-lock)
.gitignore                + targets/.build/, targets/.swiftpm/
targets/
  Package.swift           SwiftPM "WellsteadWatchCore": target path "watch/Core", tests "WatchCoreTests";
                          platforms .watchOS(.v10), .macOS(.v13)
  WatchCoreTests/         LogicTests.swift (the 61 LogicTest cases), ContractTests.swift, TypeTests.swift (Int64 asserts)
                          (no expo-target.config here, so the plugin ignores it; never name a folder _shared,
                          which the plugin adds to every target)
  watch/                  synchronized folder = the Xcode target
    expo-target.config.js type "watch", name "WellsteadWatch", displayName "Wellstead", bundleIdentifier ".watch",
                          deploymentTarget "10.0", icon "../../assets/images/watch-icon.png" (opaque 1024 PNG,
                          not expo.icon: issue #207), entitlements { "com.apple.developer.healthkit": true }
    Info.plist            WKApplication true, WKRunsIndependentlyOfCompanionApp false,
                          WKBackgroundModes [workout-processing], NSHealthShareUsageDescription,
                          NSHealthUpdateUsageDescription (no CFBundleVersion here)
    Core/                 Foundation only: Model.swift, Logic.swift, Format.swift
    App/                  WellsteadWatchApp.swift (@main + WKApplicationDelegateAdaptor: workout recovery,
                          WKWatchConnectivityRefreshBackgroundTask), Store.swift, Files.swift, Link.swift,
                          Session.swift, Alarms.swift, Haptics.swift
    Screens/              Root, Home, HistoryDetail, WorkoutPager, SetPage, Wheel, RestPage, Overview,
                          AlwaysOn, Marquee, Theme
    Debug/FakePhone.swift #if DEBUG (the plugin sets SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG in Debug)
modules/watch-link/
  expo-module.config.json "platforms": ["apple","android"],
                          "apple": { "modules": ["WatchLinkModule"], "appDelegateSubscribers": ["WatchLinkAppDelegate"] }
                          (shape from node_modules/expo-linking)
  ios/WatchLink.podspec   ExpoModulesCore, frameworks WatchConnectivity, CryptoKit
  ios/WatchLinkModule.swift, WatchLinkSession.swift, WatchLinkAppDelegate.swift
src/lib/watch-link.native.ts   today's watch-link.android.ts, moved; `satisfies` the stub's types
src/lib/watch-link.ts          stubs for web and tsc
fixtures/watch-sync/           phone.json, watch-workout.json, logic-cases.json
scripts/fake-phone.sh, scripts/check-archive-versions.sh
```

**Why the package root is `targets/`:**
- The plugin makes all of `targets/watch` one synchronized group, excluding only `Info.plist` and the config file (with-xcode-changes.js:336–370).
- So a `Package.swift` or test files inside it would compile into the app.
- SwiftPM won't take a target path outside its package root, so the root is `targets/`.

**The dry run proved:**
- The `WellsteadWatch` target, and "Embed Watch Content" with `dstPath = $(CONTENTS_FOLDER_PATH)/Watch`.
- `WATCHOS_DEPLOYMENT_TARGET=10.0` and `INFOPLIST_KEY_WKCompanionAppBundleIdentifier=com.nivedin.dailygoals`.
- `MARKETING_VERSION` synced to 1.0.0, and the team set on every target.

**Not yet proven:** `pod install`, a full build with the watch embedded, install on the paired Simulator, and `expo-doctor`. The plugin brings its own `@expo/prebuild-config ~55`, and 5.0.0 isn't tested on SDK 58.

**Branch:** `apple-watch`. Ask before each commit, as always.

### 2. Phone-side bridge

**JS:**
- Move `watch-link.android.ts` to `watch-link.native.ts`.
- In `_layout.tsx:83`, change the condition to `process.env.EXPO_OS !== 'web' && <WatchSync />`.
- Add `watchReady()` and an `onWatchState` event. Android always returns true; iOS returns `isPaired && isWatchAppInstalled`.
- `WatchSync` skips the plan query when the watch isn't ready. The query costs one query per exercise, and most iPhones have no watch. This is required, not optional.

**Native: `WatchLinkSession`, a singleton owned by the app-delegate subscriber**
- **Starting the session:**
  - Return early if `WCSession.isSupported()` is false (iPad).
  - Set the delegate, then `activate()` in `didFinishLaunching`.
  - Keep calls pending until `activationDidCompleteWith`.
  - In `sessionDidDeactivate`, call `activate()` again.
- **`publishPlan` / `publishWorkout`:**
  - Merge into the last context sent, which the module keeps itself in `Application Support/watch-link-context.plist` (see §A.8): `plan: Data`, `workout: Data` (the JSON `null` when none), `received: [id: sha256]`, `at: now`.
  - Each document is compressed with `NSData.compressed(using: .zlib)`, which is raw DEFLATE (node's `deflateRawSync`).
  - Log raw and compressed sizes in DEBUG.
  - If `updateApplicationContext` throws (not paired, or app not installed), keep the unsent keys in memory and retry on activation and on `sessionWatchStateDidChange`.
  - After a watch switch (`sessionDidDeactivate`), the whole last context goes to the new watch once the session is active again: the system keeps a context per watch.
- **`pendingWorkouts()`:**
  - Wait for activation.
  - Inflate `receivedApplicationContext["workouts"]`, a dictionary of id to deflated JSON.
  - Leave out ids whose `received[id]` equals the SHA-256 of the inflated JSON.
  - Remember the hash of each workout handed to JS.
- **`forgetWorkout(id)`:**
  - Set `received[id]` to the hash remembered when that workout was handed to JS, not the hash of what the watch lists now: a newer version the watch sent while JS was taking in the older one must not be marked received. Persisted in UserDefaults; republish the context.
  - Drop `received` entries the latest watch context no longer lists (only while the session is activated).
- **The hash, which both ends must compute the same way:** SHA-256, lowercase hex, of the inflated workout JSON exactly as the watch published it, that is the bytes `encodeWorkout` returned (`.sortedKeys`, `.withoutEscapingSlashes`) before deflating. Never of the deflated bytes. `Core/Envelope.swift` holds this logic once (`listedWorkouts`, `unreceived`, `stillListed`, `isReleased`) and the phone's pod builds it through a symlink.
- **`didReceiveApplicationContext`:** emit `onWatchWorkout`.
- **`didReceiveMessage(_:replyHandler:)` with `sync`:** reply `["ok": true]` at once, then emit `onWatchSync`.
  - Events emitted before JS listens are dropped harmlessly, because `WatchSync` takes in and publishes on mount.
- **Threading:** all delegate callbacks go onto one serial queue.

### 3. Swift model and keeping three implementations in step

- **`Model.swift`:**
  - Codable types with explicit snake_case `CodingKeys`.
  - Tolerant decoding: `Lossy<T>` arrays, a bad `up_next` becomes nil, a unit outside kg/lb becomes nil, a missing `v` means 1, and `v > VERSION` throws `NewerVersion`.
  - Custom `encode(to:)` writes explicit `null`s, because the phone checks some fields with `=== null`.
  - The encoder uses `.sortedKeys`.
  - `typealias Millis = Int64` for every `*_at` field, guarded by `TypeTests`.
- **`Logic.swift` and `Format.swift`:** one-for-one ports of `Logic.kt`, with `Calendar` and `TimeZone` passed in so tests can pin them.
- **Contracts:**
  1. **`phone.json` (phone → watch):** written by `watch.test.ts`. Kotlin and Swift make the same assertions on it.
  2. **`watch-workout.json` (watch → phone), new:** a hand-written golden with `on_phone`, a stopwatch, tagged sets, negative machine help and nulls. Kotlin and Swift do a canonical round trip of it; TS runs `readWatchWorkout` and then `applyWatchWorkout`.
  3. **`logic-cases.json`, new:** a shared table for the pure functions.
  4. **Size budget, new:** a heavy plan, zlib-compressed, must stay under 48 KB.
- **AGENTS.md:**
  - Both `Model.kt` and `targets/watch/Core/Model.swift` must match `watch-sync.ts`.
  - Add the new test commands.
  - `WATCH_VERSION` stays 1.

### 4. Watch store, sync and offline

- **What stays the same as Wear:**
  - Store is the `@Observable` twin of `Store.kt`, `@MainActor`.
  - Files in Application Support (`workout.json`, `ended.txt` with the last 50, `ended/<id>.json`, `plan.json`), written with `.atomic`. A file that won't parse is deleted.
  - At start, a `workout.json` whose id is in ended or waiting is ignored.
  - `settle`, `merge`, `start`, `copy`, `finish` and `discard` behave as on Wear.
  - Edits from the crown or a drag publish after 400 ms; everything else publishes at once.
- **Startup:** after activation, read `receivedApplicationContext`. A missing key leaves that part as it was.
- **What the watch publishes:** the running workout plus every `ended/<id>.json` that hasn't been released.
  - A file is released when `isReleased` says so: the phone's `received[id]` equals the SHA-256 hex of the file's bytes, or `taken_in` lists the id.
  - So `ended/<id>.json` must hold exactly the bytes the watch published for that workout: write the `encodeWorkout` output once and publish the file's bytes as they are, never re-encode after a merge or with other formatting. Bytes that differ from what was published never match, and the §A.13 leak returns.
  - An `updateApplicationContext` error leaves everything on disk, and the next publish retries.
- **Background task:** keep each `WKWatchConnectivityRefreshBackgroundTask`, and complete it once `hasContentPending` is false.
- **Sync button:**
  - If `!isReachable` on the watch, or `sendMessage` errors: "Phone not connected".
  - Otherwise wait up to 8 s for a phone context with a newer `at`: "Synced" if it comes, "Open Wellstead on your phone" if not.
  - The result shows for 3 s.
- **Offline:** contexts queue in the system. The phone takes them in at its next launch or return to the foreground.
- *As built (Phase 3, store):*
  - `Link` is transport only: it inflates each phone context into a `PhoneContext` (raw JSON per key, nil for a missing key) and hands it to `Store.receive`, at activation (even an empty context) and on each new one. `plan.json` moved from `Link` to `Files`, written by the store when a plan reads.
  - The store publishes after an edit (crown edits after 400 ms, or at once on `flush()`, called from `applicationWillResignActive`), at an end, and after a context only when that released a file, cleared the running workout, or an earlier publish is still owed. A phone workout taken up is not sent back, as on Wear.
  - A publish is skipped when it equals what the system holds: `Link.published`, seeded at activation from `WCSession.applicationContext`. Before activation `Link.publish` throws, and the publish is owed until the activation context arrives.
  - `finished` is the unreleased `ended/` files, so a finished workout released through `received` leaves the watch's History until a plan lists it (as on Wear when the phone deletes the item). While the phone runs its own workout it sends no plan, so that gap lasts until it ends.
- *As built (Phase 4, sync):* `Link.askToSync()` sends the message `sync` (`ContextKey.sync`, which the phone's module now reads too) and returns on the phone's reply. The store's `requestSync()` is the state machine, tested with a stand-in: not `reachable` → "Phone not connected"; otherwise the first of a context whose `at` differs from the last one before the ask ("Synced"; differs, not newer, since `at` is the phone's clock and can be set back, while the context activation reads again keeps its `at`), the message failing ("Phone not connected"), or the wait running out ("Open on iPhone", the watchOS wording); the result shows 3 s. The phone has 16 s to answer, then 8 s to send as on Wear, because on the Simulator the answer itself came late: 7 s after the ask once with the phone app frontmost (its context 9.4 s after, which an 8 s wait counted from the ask would have missed), and 9.7–12.6 s after a force-quit while the system launched the app in the background.
  - *Force-quit, measured with the final code (Release iPhone app on the Simulator, watch frontmost 60–150 s after each ask):* the system launched the phone app and the native module answered every time, but its JS didn't always start. In one run it did: it took in at 12.6 s and its context came 14.4 s after the ask, so the watch said "Synced". In two runs no JS ran and no context came in the 1–2.5 minutes watched, and the watch said "Open on iPhone" at about 19 s. In a fourth launch JS started 10 s after the answer but sent nothing until the next ask, whose answer took 19.1 s and whose context came 0.6 s after it, too late for that ask, and was taken in. A Debug build's background launch never mounted JS (answers after 23–29 s). That was the phone being suspended, settled below; how a real iPhone behaves is a Phase 6 check.
  - *Settled at the Phase 4 gate (Release iPhone app on the Simulator, signed out):* after a force-quit the system launched the app for the message, the module answered, and iOS suspended the app 1.6 s later (runningboard: `running-suspended`), before JS had started. `WatchLinkSession` now holds a background task (`watch-sync`) from the `sync` message until 2 s after the last context it sends, at most 25 s. With it, three force-quit runs in a row said "Synced" 11.7–14.2 s after the ask: the answer came after 8–10 s, JS took in 2–3 s after that, and the task ended 2 s after the plan went. Backgrounded or frontmost, "Synced" came about 2 s after the ask. A watch with no phone in reach says "Phone not connected", and each result clears after 3 s.
- *Settled at the Phase 3 gate (paired Simulators, signed out):* a watch-started set reached the phone's running workout; a finished workout reached History and its file went by `received`; a discarded workout the phone never had was let go by `received`, with no row on the phone; a phone-started workout continued on the watch, crown edit and check included, and the phone's discard cleared it there; a workout finished while the phone app was closed arrived at its next launch and was let go. A fresh install of both apps sent the plan on first launch in either order. Once, the Simulator's `wcd` briefly reported the watch app as not installed (`WCErrorCodeWatchAppNotInstalled`) after a UI-test runner was installed on the watch; the phone kept the unsent keys and sent them once the state came back, here after the watch app was installed again.

### 5. Screens

Unchanged from the earlier plan:
- Theme from the plan's `fill` and `text`, with Kotlin's defaults, so no accent is hard-coded.
- `NavigationStack` and `List` for Home, a horizontal `.page` TabView for the workout, and crown wheels via `digitalCrownRotation(detent:…isHapticFeedbackEnabled:onChange:)`.
- Compact layout at 215 pt tall or less, a capped dynamic type size, and touch targets of at least 44 pt.
- Always On through `isLuminanceReduced` and `TimelineView(.everyMinute)`, and the marquee only while active.
- The haptic table as before; the mockups stand.
- *As built (Phase 3, screens):*
  - `Root` shows the running workout whenever there is one, as Wear's `App()` does, with no back button: Finish and Discard are the only ways out. Otherwise Home once the phone's first context or a saved plan has read, or "Update the watch app". The two cross-fade. Home is a `NavigationStack` and `List`: Up Next (in the accent fill), then the templates.
  - The workout is a horizontal `.page` `TabView`. The set's page is centred between the clock and the page dots: the exercise (scaled down to 0.8 before it truncates; the marquee is Phase 5), its set label and the rest left (a countdown, until the rest page in Phase 4), a wheel per field, the Last/Try line, and ‹ ✓ › with 44 pt touch areas. The wheels are 62 pt tall on every watch, where Wear's are 54dp; on 41 mm and smaller (`Screen.compact`, ≤ 215 pt) the buttons are smaller. Dynamic type stops at `.xLarge`, `.large` when compact.
  - Unlike Wear, a wheel's value stays white and the accent goes on its label and a 2 pt outline, as watchOS's crown-focused controls do; the neighbours fill the rest of the wheel exactly and fade toward its edges instead of being cut.
  - Each wheel is focusable with its own `digitalCrownRotation(detent:)`; focus follows the chosen wheel while the set's page shows and leaves it on the second page. A tap chooses a wheel. There is no drag, unlike Wear: a drag gesture on the wheels kept a sideways swipe there from turning the page, and every Apple Watch has a crown.
  - The second page has, for now, the workout's name and clock, then Finish (after a set is checked, in the fill) and Discard as 44 pt capsules, each asked on the button; Discard turns red once asked. Its exercises come in Phase 4. Checking the last set moves there, as on Wear. ✓ is the double-tap primary action on watchOS 11 and later, while the set's page shows and only to check: undo takes a tap.

- *As built (Phase 4, screens):*
  - A checked set's rest covers the set's page with `RestPage`: the time left in a ring that empties (eased a second at a time; Reduce Motion steps), −15 and +15 as round buttons either side of it, the next set (a tap opens the set's page while the rest runs on), and Skip. Wear's ring runs round its round screen; here it's round the time, and ±15 flank it so the page fits under the clock on 41 mm. The set's page shows the rest left as a chip that a tap goes back to; Overview opens an exercise over a running rest, as on Wear. When a rest ends with the app on screen the watch plays `.notification`; asleep or late it doesn't, and that's the alarms' job in Phase 5 (`WorkoutPager.followRest`, which sleeps again until the wall clock agrees the rest is over, since the sleep runs on its own clock, and which the page's clock re-reads on each return to the foreground). The next set reads as its values (footnote, semibold) over the exercise's name (caption2, secondary), so a long name never cuts the numbers; a set with none shows the name alone. The time is 38 pt (32 on 41 mm, scaling to fit "10:00") in a 6 pt ring; ±15 are touched at 44 pt on every size.
  - A timed set's wheel has a Play button beside it; the stopwatch counts as a clock ("0:03") where the wheel was, in a filled box with no outline, since the crown has nothing to turn, in the accent once at its time (`.directionUp` then, on screen only), and ✓ becomes Stop, which writes the seconds and checks the set, as `stopStopwatch` does.
  - Supersets need nothing on screen: `order()` takes turns, and a rest follows only the group's last exercise, as on Wear. `Template.start` (and so Copy Workout) gives each superset a fresh id, on Wear too, as the phone's `insertWorkout` does, so a workout's groups are its own; the phone's `createSuperset` now also touches only its own workout's rows, so a workout that already shares ids (one started on a watch before this) can't merge another's groups.
  - The second page is a `List` in a `NavigationStack` of its own, so rows fade under the time: the name and clock, each exercise with a progress ring and "2/3 Sets", then Finish and Discard; checking the last set scrolls to them, asked for by `WorkoutPager` and done once the page shows, since the list off screen doesn't scroll. An exercise the phone left with no sets ("0/0 Sets") opens nothing: `pageOf` returns nil for it, on Wear too (null), where tapping one used to crash both apps.
  - Home adds Sync and History (`fullHistory`); Sync shows a spinner while it waits, and with no templates the line that says so ("Open Wellstead on your phone", or "Make a template on your phone" once the phone has sent its plan) fades out, in place, while Sync shows its result; an entry pushes `HistoryDetail` (volume, time, sets, PRs, Copy Workout, then what was done, its exercises keyed by place, as the phone sends a past workout's exercises without ids). As on Wear, nothing starts an empty workout on the watch: one from the phone shows "Add exercises on your phone". "Update the watch app" was already there; Wear has no "Update the phone app".
  - `App/Time.swift` holds the countdown arithmetic (`secondsLeft`, the twin of a private function in `Screens.kt`, and `ticks`), built and tested by the package.

### 6. Session, heart rate, alarms and notifications

- **The session:**
  - `HKWorkoutSession` with `.traditionalStrengthTraining` indoors, plus `HKLiveWorkoutBuilder`.
  - It starts when a workout becomes current while the app is frontmost, and ends when the workout clears.
  - `handleActiveWorkoutRecovery()` calls `recoverActiveWorkoutSession`.
  - If `errorAnotherWorkoutSessionStarted` arrives, fall back to the no-session path.
- **Permissions and saving:**
  - Ask for authorization on the watch at the first start: share workouts, read heart rate.
  - `discardWorkout()` at the end.
  - A refused heart-rate read shows "–". Heart rate is hidden only when Health isn't available or no session started.
- **Alarms without a session:** local `UNNotification`s at `rest_ends_at` and at the stopwatch target. They are replaced on ±15 and removed on skip, undo or end. Notification permission is asked only on this path.
- **The phone's mirrored "rest over":** suppress it in `willPresent` while a workout runs. This is unverified for notifications forwarded from the iPhone.
  - Fallback: the phone skips scheduling `rest-over` while `WCSession.isReachable`, which on iOS means the watch app is running.
  - Last resort: an optional `rest_from: "watch"` key.
- **Smart Stack:** the phone's Live Activity in the watch's Smart Stack (watchOS 11+) is cosmetic. No complication in v1.
- *As built (Phase 5):*
  - Owner decision 4 changed on 2026-11-20: the watch saves a workout finished on it to Apple Health with its heart rate (`builder.finishWorkout()`, sync identifier the workout's id), and sets `health_saved` on that document; the phone records it in `health_by_watch` and never writes it. A discarded workout, or one ended on the phone, is discarded on the watch and saved by the phone as before. An edit or delete on the phone can't reach the watch's copy, since each app can only change what it saved.
  - `App/Session.swift` implements the store's `Recorder`: the store tells it the running workout after every change, asks `willSave` as a workout finishes here, and hands it the ended one. The session starts only with the app frontmost (the permission sheet), from the workout's own start, asks once for share workouts and read heart rate, and is not started past `HEART_LONGEST`. `errorAnotherWorkoutSessionStarted`, or any failure, gives that workout up for good. `handleActiveWorkoutRecovery` and every start first recover a session left running; it's kept only when its metadata names the running workout.
  - Heart rate: `HeartState` keeps the last two minutes (`keepBeat`, then `window()`); Apple Health keeps the rest and the iPhone's card reads it there, so no `WatchHeart` is handed over (`pendingHearts` is empty on iOS). Live: the phone's `heart` message every `HEART_ASK`, the watch's `heart_live` while the lease lasts, only when reachable (`ContextKey`).
  - Screens: the pill beside the set's place (BPM alone on 41 mm over a rest); with a session the rest page is the mockups' W2 (time, next set on one line, card, −15/Skip/+15), else the Phase 4 ring. Room is kept while measured, as on Wear. Always On: `Countdown` says `Rest`, the stopwatch `Timing`, the ring stops, the heart keeps a dim line. `Marquee` slides long names, still with Reduce Motion, dimmed or in the background.
  - Alarms: `App/Alarms.swift` lines up "Rest over" and the stopwatch as notifications only while no session runs, asking for notifications the first time. With a session, `WorkoutPager` buzzes in the background too.
  - Not done, for the real watch: whether the iPhone's own "rest over" notification also reaches the wrist during a session (the double buzz), and real heart rate.
  - Debug: `-FakeHeart YES` measures without HealthKit, `-FakeDim YES` draws Always On (it reaches the rest page's own body but not every child view, unlike the real display).

### 7. Phases

| Phase | Work | Gate | Estimate |
|---|---|---|---|
| **0. Scaffold** | Branch, plugin at 5.0.0, app.json, hello-world target with `WKApplication` | `prebuild -p ios --clean`, `pod install`, `expo-doctor`, a full build, the watch app installed on the paired Simulator (iPhone 18 Pro Max ↔ Series 12 46 mm) and launched. Remove the dry run's app from Simulator `F64A3EAF…` first. | 0.5–1 day |
| **1. Core and tests** | Model, Logic, Format; contracts, the cases table, Int64 asserts, the size budget | `swift test`, `xcodebuild test` on the Series 9 41 mm watch Simulator, `./gradlew testDebugUnitTest`, `npm test` | 2–3 days |
| **2. Bridge** | iOS module, `watch-link.native.ts`, `watchReady`, a watch `Link` that logs | Plan and workout reach the watch Simulator; sizes logged; `receivedApplicationContext` survives a relaunch of both apps | 2 days |
| **3. Thin slice** | Store, Home, start, set page | A watch-started set appears on the phone. Finish appears in History and `received` or `taken_in` releases it. A discarded never-on-phone workout is released. A phone workout appears on the watch. An offline start arrives later. | 3–4 days |
| **4. Full workout** | Rest, supersets, page 2, stopwatch, empty workout, History and Copy, Sync, "Update the watch app" | Sync with the phone app in the background (and after force-quit) | 3–4 days |
| **5. Session and polish** | HealthKit, alarms and fallback, haptics, Always On, marquee, compact layout, recovery | Series 9 41/45 mm Simulators | 3–5 days |
| **6. Real watch and release** | §8 device checks, the archive version script, iPad install check, screenshots; SPEC (Watch app section for both, out of Later, "doesn't save heart rate"); AGENTS.md | All device checks pass | Needs hardware |

### 8. Testing

- **Unit tests:**
  - `cd targets && swift test`.
  - `xcodebuild test -scheme WellsteadWatchCore -destination 'platform=watchOS Simulator,name=Apple Watch Series 9 (41mm)'`. Confirm the scheme name with `xcodebuild -list`.
- **The real pair:** an iPhone Simulator running the dev build, paired with a watch Simulator. Application context and `sendMessage` work there, though Apple calls the Simulator flaky for this. `transferUserInfo` and `transferFile` aren't trusted there.
- **FakePhone:** `Debug/FakePhone.swift` plus `scripts/fake-phone.sh`, using `simctl get_app_container <watch> com.nivedin.dailygoals.watch data`, to feed fixtures in and read dumps out.
- **Account caution:** a signed-in iPhone Simulator syncs to your real account. Clean up and report what was touched.
- **Only a real watch can check:**
  - Crown feel and haptics, Always On, background buzz.
  - Out-of-range delivery and the payload limit.
  - arm64_32 at runtime, real heart rate.
  - The double rest buzz, and the background wake after force-quit.

### 9. Owner decisions (recommendation first)

1. **watchOS 10.0 minimum.** It pairs with iOS 17, and the plugin default is otherwise 9.4.
2. **Companion app, not independent.** `WKRunsIndependentlyOfCompanionApp = false`.
3. **Bundle id `com.nivedin.dailygoals.watch`.**
4. **Discard the watch's workout in v1;** the phone stays the only Health writer. Later, if wanted: the watch saves and sets an optional `health_saved`, and the phone skips its own write.
5. **No `startWatchApp` and no complication in v1.**
6. **Application context only, zlib-compressed,** with an iOS-only `received` acknowledgement. Use `transferFile` only if the size budget fails on device.
7. **Use `@bacons/apple-targets` pinned at 5.0.0.** If it fails Phase 0, fall back to our own `plugins/watch-target.js`.
8. **Keep the work on the `apple-watch` branch until Phase 6** if the iPhone app should ship first, because every iPhone build that contains the watch needs Apple Watch screenshots.
9. **Move the fixtures to `fixtures/watch-sync/`.**
10. **Buy or borrow an Apple Watch before TestFlight.** The Simulator covers Phases 0–4.

**Main risks:**
- The plugin on SDK 58.
- The undocumented payload limit.
- Simulator flakiness.
- Whether a background wake mounts `WatchSync`.
- arm64_32.

**Files:**
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/SPEC.md` (the "Watch app" section; line 515 "Later")
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/app.json`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/src/app/_layout.tsx:83`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/src/components/watch-sync.tsx`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/src/db/watch.ts` (lines 35–42 `getTakenIn`; lines 323–344 `applyWatchWorkout`, the discard leak)
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/src/db/watch.test.ts:554`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/modules/watch-link/android/src/main/java/expo/modules/watchlink/WatchLinkModule.kt`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/watch/src/main/java/com/nivedin/dailygoals/Store.kt`
- `/Users/nivedin/Developer/Coding/Hobby/projects/dailygoals/node_modules/expo-linking/expo-module.config.json`
- Dry run: `/private/tmp/claude-501/-Users-nivedin-Developer-Coding-Hobby-projects-dailygoals/11d10bf9-5df8-4ed3-a179-20f8c19f1e36/scratchpad/proj/node_modules/@bacons/apple-targets/build/` (`configuration-list.js:263–320`, `with-widget.js:183–254`, `with-xcode-changes.js:336–370`)
- Apple docs text: `/private/tmp/claude-501/-Users-nivedin-Developer-Coding-Hobby-projects-dailygoals/11d10bf9-5df8-4ed3-a179-20f8c19f1e36/scratchpad/appledocs/`

**Sources:**
- [isReachable](https://developer.apple.com/documentation/watchconnectivity/wcsession/isreachable)
- [updateApplicationContext](https://developer.apple.com/documentation/watchconnectivity/wcsession/updateapplicationcontext(_:))
- [sendMessage](https://developer.apple.com/documentation/watchconnectivity/wcsession/sendmessage(_:replyhandler:errorhandler:))
- [sessionDidDeactivate](https://developer.apple.com/documentation/watchconnectivity/wcsessiondelegate/sessiondiddeactivate(_:))
- [requestAuthorization](https://developer.apple.com/documentation/healthkit/hkhealthstore/requestauthorization(toshare:read:completion:))
- [HKWorkoutSession](https://developer.apple.com/documentation/healthkit/hkworkoutsession)
- [WKApplication forum 812552](https://developer.apple.com/forums/thread/812552)
- [WKApplication forum 796860](https://developer.apple.com/forums/thread/796860)
- [iPad install forum 721219](https://developer.apple.com/forums/thread/721219)
- [apple-targets #147](https://github.com/EvanBacon/expo-apple-targets/issues/147)
- [apple-targets issues](https://github.com/EvanBacon/expo-apple-targets/issues?q=watch)
- [payloadTooLarge](https://developer.apple.com/tutorials/data/documentation/watchconnectivity/wcerror/payloadtoolarge.md)
- [WWDC21 data transfer notes](https://wwdcnotes.com/documentation/wwdc21-10003-there-and-back-again-data-transfer-on-apple-watch/)