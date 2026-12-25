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
cd watch && ./gradlew testDebugUnitTest assembleRelease  # the watch app's tests and APK
cd server && npm test && npm run typecheck   # the sync server's tests (node:sqlite) and types; npm run dev serves it locally
cd admin && npm test && npm run typecheck    # the admin dashboard's tests and types; npm run dev serves it with the sync server
```

Run tests, lint and typecheck before declaring any task done.

## Project

- Product and scope: `SPEC.md`.
- **Design standard: `DESIGN.md`.** Read it before designing or building any UI: every screen, new or reworked, is held to it, and its look is approved as mock-ups before any code.
- The app's name is Wellstead. Identifiers keep its first name, `dailygoals`, and must not be renamed: the package `com.nivedin.dailygoals`, the `dailygoals://` scheme, the database file `dailygoals.db`, and the Worker `dailygoals-api`.
- `src/db/` is the whole data layer: plain SQL over `expo-sqlite`, one file per area (`workouts`, `templates`, `exercises`, `settings`). Every function takes the database as its first argument, so tests run it against an in-memory `node:sqlite` database (`test-db.ts`).
- Schema changes go in a new entry in `src/db/migrations.ts`; never edit a shipped migration.
- Rows are soft-deleted (`deleted_at`) and keyed by UUID, and every write sets `updated_at`: sync keeps the newer row. Weights are stored in kg.
- `server/` is the Cloudflare Worker that signs in with Google and syncs, a separate npm package. `src/lib/sync-protocol.ts` defines what it and the phone exchange, and `src/db/sync.ts` is the phone's side. A new table that should sync needs `recordChanges` in its migration and an entry in `syncedTables`.
- `admin/` is the owner's dashboard, another npm package: the Worker `dailygoals-admin` and its page (React, Three.js for the accounts' Constellation), bundled by `build.mjs`. Cloudflare Access guards it, and the Worker checks Access's signed assertion on every request, the page included; `DEV_LOCAL=1` in its `.dev.vars` lets only localhost in. It reaches the sync server through a service binding to `AdminApi` (`server/src/admin-api.ts`), which has no URL; `src/lib/admin-protocol.ts` defines what they exchange. It shows counts, never what a workout holds and never heart rate. Cloudflare's own numbers come from its GraphQL analytics with a read-only token, the secret `CF_API_TOKEN`; the plan's included usage starts again on `BILLING_DAY`.
- `workout_heart` holds heart rate, which is health data: it never syncs (no `recordChanges`, not in `syncedTables`) and is never exported or logged. A soft delete of its workout removes it by trigger; hard deletes are handled in `sync.ts` (`endAccount` empties it, `dropCopies` moves it, `dropOrphanHearts` runs once a sync catches up and after a replace). Never add an `AFTER DELETE` trigger: signing in deletes and re-inserts every workout. It's local bookkeeping like `health_change`, without `updated_at` or `deleted_at`, stored cleaned and clipped to the workout's times when read.
- Screens read with `useQuery` (`src/db/use-query.ts`), which re-runs when the database changes, once any open transaction is done: pass `tables` for a query that's costly, and use `useSettings()` and `useActiveWorkout()` for those two. There is no other state store.
- A write of more than one statement goes through `transaction` (`src/db/transaction.ts`), never `db.withTransactionAsync`: it queues them, as two at once on the one connection undo each other. It isn't re-entrant, so nothing called inside one may open another.
- Wellstead Plus's AI: `src/lib/ai-protocol.ts` defines what the phone and the server exchange and checks Claude's answer on both sides; `server/src/ai.ts` counts the account's allowance in D1 (`ai_request`) and asks Claude Sonnet 5.5 for structured JSON. The phone sends training data only, never a name or email, and asks once before the first request (`ai_consent`). A program names exercises by their place in the request's list; `src/db/program.ts` applies it as a folder of templates and the weekly schedule. Weekly Review: the phone works out the week's facts (`src/lib/review.ts`) and asks Claude only when something is off; Claude picks from a closed list of changes, and any number its reason quotes must be in the facts. `weekly_review` keeps each week's facts and answer on the phone: local bookkeeping that doesn't sync, emptied whenever the phone's data is.
- `watch/` is the Wear OS app, a separate Gradle project in Kotlin, signed with the phone app's key so it can reach the phone. `src/lib/watch-sync.ts` defines what the two exchange, and `watch/.../Model.kt` must match it. That includes `WatchHeart`; `watch/src/test/resources/watch-heart.json` is written by hand, the watch writes it back key for key and the phone takes it in. The watch measures heart rate in `HeartService`, a `health` foreground service, which Android lets start only while the app is in front: `Heart.start` does nothing unless `MainActivity` is resumed, and `onResume` calls it, so a workout begun from the phone or an alarm starts measuring when the app is opened. It uses the sensor directly, not the Health Services library (the owner's decision). Debug builds add `FakePhone`, which stands in for the phone on an emulator.
- Release builds of both apps are signed with the key `keystore.properties` names (`plugins/release-signing.js`, `watch/build.gradle.kts`). That file and the key stay out of git; without it a release falls back to the debug key, which Google sign-in rejects. Debug builds always use the debug key.
- The 3D body is `assets/body/body.bin`, skinned to the 25 bones in `assets/body/rig.json` (rebuild with Blender `-b --factory-startup --python scripts/body-rig/export.py -- <muscles.glb>` after changing the rig or `scripts/one/lifter.py`, which mends the muscles). Each exercise's How-To clip is pose code in `src/lib/motion/library/` (one file per family; `pose.ts` documents the keys): two or three poses, which `src/lib/motion/solver.ts` turns into the whole body every frame (spine by its turns, arms and legs by two-bone IK towards their poles, hands round the handle, feet flat). `src/lib/exercise-clips.ts` maps exercises to clips. To look at a clip while writing it: `npx tsx scripts/body-motion.ts <clip> 4 > frames.json`, then Blender `-b --factory-startup --python scripts/body-rig/preview.py -- <muscles.glb> frames.json <dir>` renders what the app plays (`APP=1` through the app's own camera). While writing poses, `npx tsx scripts/body-joints.ts '<pose>'` prints where the joints land and `npx tsx scripts/body-reach.ts [clip]` how far hands and feet fall short. The equipment is code too, in `src/lib/motion/props.ts`: boxes (rounded for upholstery), cylinders and lathe outlines (plates, dumbbells, rings) at real sizes, in four materials whose colours per theme are `propFinishes`. `src/components/body/prop-geometry.ts` builds each piece and merges it into one mesh per material, so keep a piece under 6,000 triangles and 8 meshes (`prop-geometry.test.ts` checks). A part marked `moves` follows the body through `src/lib/motion/mechanism.ts`: a `stack` rises with its cable (two to one) or its arm, from rest at the easy end of the rep; an `arm` turns about the clip's `arc`, the pivot by the knee that the ankles swing round (`onArc` in the solver), so a top pose must not straighten a knee past its pivot. Draw nothing new by hand in `clip-scene.ts`: add shapes to the piece. The iOS Simulator draws GL in software, so check clips on the Android emulator or a device.
- Heart-rate red is `heart`, `heartText`, `heartHot` and `heartDeep` in `useColors()` (`heartColors`), the same for every accent and plain hex: never the accent, never `destructive`, and kept looking apart from every accent (`colors.test.ts` measures it; the watch's `HeartRed`, `HeartHot` and `HeartDeep` match). Inside Skia use `hex` and these, never `useColors()`'s other values, which on iOS are system colours Skia can't draw. A Skia `Canvas` that keeps redrawing inside a view at opacity 0 freezes iOS for about a second: keep it at 0.004 or more, or unmount it (`showing()` in `src/components/one/scene.tsx`). Text in Skia takes its font from `systemFont()` (`src/lib/system-font.ts`): on Android `matchFont` without a family draws nothing.
- The workout has two views, Table (`src/app/workout.tsx`) and One at a Time (`src/components/one/`, its logic in `src/lib/one/`, both `workout_view` in `settings`). Which set is next is `setNow` for both. The pictures in `assets/one/` and `src/components/one/art.ts` are written by `scripts/one/export.py` from Blender renders (`scripts/one/render.py`, one scene per picture in `scenes.json`), never edited by hand, and drawn to one camera, `src/lib/one/camera.ts`. An exercise with a clip and no picture of its own is drawn on the phone instead, by `src/components/one/studio/`, from the same body and clip: `shoot.ts` sets its camera, lamps and things (`src/lib/one/shots.ts` holds what one exercise has different), `studio.ts` and `shaders.ts` draw it, and `darkroom.ts` queues what's needed and keeps it as Skia pictures, always in burgundy, which is recoloured as they're shown. What waits for the graphics chip (`readPixels`, `getUniformLocation` and the like) freezes an iPhone while the app isn't in front, so only the darkroom calls the studio. It gives up on a phone that's too slow, and on one without a graphics chip, as the iOS Simulator is: the exercise then shows the standing body, so check drawn scenes on an Android emulator or a phone.
- Colors come from `useColors()` in `src/constants/theme.ts`. One accent at a time: the user picks it in Settings from `src/constants/accents.ts`, and burgundy is the default. Never hard-code an accent colour.
- A view that enters or exits does it with `fadeIn`, `fadeOut` or `riseIn` from `src/lib/motion.ts`, never Reanimated's `FadeIn` and the like bare: with Android's animations off those can leave the view invisible. Anything that moves instead needs a `useReducedMotion()` branch that fades.
- The app's mark is the W. `src/components/brand-mark.tsx` draws it flat in one colour, in two cuts chosen by its height in pixels, from the same drawing as `assets/brand/`. The icons are one design drawn for each place: `assets/expo.icon` (Icon Composer, Liquid Glass) for iPhone, and from it `assets/images/` (Android's adaptive layers, the splash's W, the notification icon, the favicon) and the Wear launcher (`watch/src/main/res/mipmap-xxhdpi/ic_launcher.png`); the Apple Watch app takes a flat render too, as its target can't take an Icon Composer file. A change to one is made to all. The splash image is the W edge to edge, so its `imageWidth` in `app.json` is the W's width, and `splash.mark` in `src/lib/splash.ts` must match it.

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
