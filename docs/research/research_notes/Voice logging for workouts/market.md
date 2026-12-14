# Voice logging for workouts: market, reception, dictation tools, food-logging analogue (as of 2026-12-14)

Method note: about 30 searches and fetches on 2026-12-14. Reddit could not be fetched ("Claude Code is unable to fetch from www.reddit.com"), and searches surfaced no Reddit threads, so first-hand forum reception is mostly missing. Google Play pages for GhostFit and Repvoice came back truncated, so their details come from search snippets only. Many "comparison" pages are written by competing apps (Sleet, SensAI, GhostFit, Slate, Nutrola, Willow, Spokenly, etc.). They are flagged where used. App Store version histories show month and day but not the year.

## 1. Which workout apps ship voice logging, and how does it work?

### Takeaway
None of the big strength loggers (Hevy, Strong, Fitbod, and in what I found JEFIT, Alpha Progression, Whoop, Garmin) ships voice set logging as of late 2026. Voice logging lives in a long tail of small, mostly 2025–2026 "voice-first" apps (Copper, RepTalk, RepLog, GhostFit, Repvoice, Sleet, Liftly, Audilift, EchoLift, SayLift, Strongbro and others). Almost all of them use the same pattern: tap the mic, say a free-form phrase, a cloud LLM parses it, a review screen lets you edit, then you save. Apple's Workout Buddy is voice *output* (a coach talking to you), not voice input.

### Cited Findings
**Incumbents: no voice logging found**
- Hevy's July 2026 community update lists Trainer upgrades (Pro), a native navigation rework, Liquid Glass / Material 3 and Strava sync. There is no voice feature. Hevy states "Our philosophy is to keep the app simple, so every feature gets a lot of thought before it ships". — [Hevy community update, July 2026](https://www.hevyapp.com/community-updates/july-26/)
- Hevy's help pages describe set entry only by tapping "+ Add Set". — [Hevy](https://www.hevyapp.com/?p=10518)
- Hevy Trainer is described as algorithm-based program generation, not voice. — [Announcing Hevy Trainer](https://www.hevyapp.com/announcing-hevy-trainer/)
- A 2026 Slate comparison marks Hevy, Strong and Fitbod as lacking voice logging (competitor-written). — [Slate](https://slatefitness.app/blog/best-workout-tracker-app-2026)
- Sleet claims to be "the only mainstream" Android gym tracker with voice logging and says Hevy, Strong, Fitbod and JEFIT need manual entry. This is an unsourced competitor claim. — [Sleet blog, updated 2026-07-15](https://sleetgymtracker.com/blog/voice-logging-gym-tracker/)
- Liftly markets itself against incumbents: "No fumbling with your phone between sets like in Strong or Hevy". — [Product Hunt: Liftly](https://www.producthunt.com/products/liftly-voice-powered-workout-logging/reviews)
- A user on Bevel's feature board asks for "Describe workout" AI auto-capture: speak a description, and AI parses exercise, weight, sets and reps. This shows unmet demand in an adjacent app. — [Bevel Canny](https://bevel.canny.io/feature-requests/p/describe-workout-ai-auto-capture)
- I found no voice logging for Whoop, Garmin, Alpha Progression, Fitbod or SensAI. The SensAI listing offers chatting with an AI coach, not spoken logging. — [SensAI App Store](https://apps.apple.com/app/id6738963099) (absence of evidence; see Gaps)

**Apple Workout Buddy (watchOS 26): voice output, not input**
- Workout Buddy is an Apple Intelligence feature with a "dynamic generative voice built using voice data from Fitness+ trainers". It supports Functional and Traditional Strength Training and launched in English. — [Apple Newsroom, June 2025](https://www.apple.com/newsroom/2025/06/watchos-26-delivers-more-personalized-ways-to-stay-active-and-connected/)
- It needs Bluetooth headphones and a nearby iPhone that supports Apple Intelligence. — [Tom's Guide](https://www.tomsguide.com/wellness/fitness-trackers/apple-watch-just-got-an-ai-fitness-coach-how-to-enable-workout-buddy-in-watchos-26); [T3](https://www.t3.com/au/active/fitness-trackers/apple-just-gave-your-workouts-a-personal-ai-coach-on-the-apple-watch); [heise](https://heise.de/-10475361)
- A TechRadar reviewer "couldn't get it to work with the Traditional Strength Training workout type" for a long time and turned it off. — [TechRadar](https://www.techradar.com/health-fitness/i-tried-watchos-26s-workout-buddy-but-had-to-turn-it-off-heres-why)
- SmartGym uses iOS 26 Foundation Models on-device to turn pasted plain-text workouts into structured routines. It has no voice logging. This is the closest example of on-device natural-language parsing in a strength app. — [9to5Mac, 2025-09-15](https://9to5mac.com/2025/09/15/smart-gym-apple-intelligence-ios-26/)

**Voice-first apps: mechanics** (all from vendor listings, unverified)
- **Copper (iPhone + Apple Watch).** Example phrases: "Bench press, 185 pounds, 8 reps, RPE 8", and several exercises in one recording ("20 jumping jacks, 20 butt kicks, 20 air squats"). On Apple Watch you can "record from your wrist between sets", with heart rate captured per set. It works offline and syncs later. The listing does not describe a confirmation step. Version 1.1.1 says extraction "should only take ~3 seconds". The first release was Jan 9 (year not shown). — [App Store: Copper](https://apps.apple.com/us/app/coppers-corner/id6745196643)
- **RepTalk (iPhone).** A mic sits on each exercise card. Example: "Bench press, 90 kilos, 8 reps". You "review and edit every parsed value before saving". It flags unsure values instead of guessing, asks which equipment you used when that is ambiguous, and rejects silent or noisy clips. It supports English and Arabic with auto-detection. Offline clips upload when you reconnect, so parsing is server-side. — [App Store: RepTalk](https://apps.apple.com/app/id6759191361)
- **Sleet (Android).** Tap the mic once, then it "listens continuously" and shows a live partial transcript. Gemini 2.5 Flash extracts exercise, sets, reps and weight. A confirmation sheet with editable fields appears, and nothing saves until you confirm. Examples: "80 kilos, 8 reps", "deadlift 100 kg for 5". It recommends saying the exercise name first. It supports English and Hindi (the page also says "any language", so it contradicts itself). — [Sleet blog](https://sleetgymtracker.com/blog/voice-logging-gym-tracker/)
- **Repvoice (Android).** Formats include sets × reps @ weight, reps only, holds in seconds, and "pull ups 8 7 6" (a rep list for consecutive sets). It imports Strong/Hevy history. This comes from a search snippet; the Play page would not load. — [Google Play: Repvoice](https://play.google.com/store/apps/details?id=app.repvoice)
- **GhostFit (Android).** A recent release note says voice logging "no longer saves filler words like 'hello' as exercises", which shows the free-form parser misfiring. — [Google Play: GhostFit](https://play.google.com/store/apps/details?id=com.fytlog.app) (from a search snippet)
- **FitLog.** You "review before saving" and it "flags unclear input rather than guessing". — [Google Play: FitLog](https://play.google.com/store/apps/details?id=com.geojorgco.habito&hl=en_AU)
- **SayLift.** AI turns a spoken *session* into a log, with a review/edit screen. Manual logging and history work offline. — [SayLift](https://saylift.app/)
- **RepMates.** Hands-free voice logging. New sets are grouped with recent sets logged within 2 hours. — [RepMates](https://www.repmates.com/)
- **SaySet.** Transcribes voice to text and discards the audio. You can pick a language when sets are misheard. — [SaySet](https://sayset.fit/)
- **Strongbro / "AI Workout & Strength Log".** Example: "bench press, four sets of eight at 225". — [App Store](https://apps.apple.com/us/app/ai-workout-strength-log/id6753957299)
- **EchoLift.** Claims on-device voice processing, no account, data stays on the phone. — [App Store: EchoLift](https://apps.apple.com/app/echolift/id6757499671) (from a search snippet)
- **Audilift.** Voice logging from iPhone or Apple Watch, with an AI step that structures the transcript. — [App Store: Audilift](https://apps.apple.com/tr/app/audilift/id6755494841) (from a search snippet; the US page returned 404)
- **Huberbro.** Paid-only voice logging. Can record sets with the phone locked. (From a search snippet, unverified, and no direct URL was captured beyond the search result set.)
- **Liftly.** "3 sets of 10 bench press at 185 … tracked instantly". Launched about 2025 with 7 upvotes on Product Hunt. — [Product Hunt: Liftly](https://www.producthunt.com/products/liftly-voice-powered-workout-logging/reviews)
- **Forge.** Voice logging for personal trainers logging clients. AI structures transcripts into exercises with sets, reps, weights and *confidence scores*. — [Forge](https://trainwithforge.fit/)
- **GymNote.** Voice ("dumbbell curl 15 reps 12kg") alongside typing and a tap-based guided form. — [App Store: GymNote](https://apps.apple.com/app/id6757185498)
- **Others in the same niche:** VoiceFitLog, W8Log, Elevus, Settify, Bolo, EchoLift, Maximus (voice input plus time under tension). — [VoiceFitLog](https://apps.apple.com/us/app/id6454792467); [W8Log](https://apps.apple.com/app/id6744664977); [Elevus](https://apps.apple.com/app/elevus/id6760205476); [Settify](https://apps.apple.com/au/app/settify/id6766423380); [Maximus](https://maximusfitnessapp.com/)

### Inferences
- The shared pattern is: push-to-talk (a tap on the mic, often per exercise card), free-form phrase, cloud LLM parse, editable confirmation sheet, save. No app I found does true always-on wake-word listening. Sleet keeps listening after one tap, but it is still started by a tap.
- The phrases cluster around "<exercise> <weight> <unit> <reps>" and "<exercise> <sets> of <reps> at <weight>", plus rep lists ("8 7 6"). Units are spoken ("kilos", "pounds"), so the parser must handle mixed units. In this app weights are stored in kg.
- Confirmation before saving is the norm (RepTalk, Sleet, FitLog, SayLift). Flagging low-confidence fields rather than guessing appears in several apps (RepTalk, FitLog, Forge's confidence scores).
- Only Copper and Audilift clearly claim Apple Watch voice capture. I found no app claiming Wear OS voice logging.
- In an app where sets are pre-filled from last time, a completed set is often one tap, and voice is slower than that. Voice's comparative advantage is (a) adding an exercise by name, (b) entering a set that *differs* from the pre-fill, and (c) logging away from the phone, from the watch or with the phone in a bag. Nearly all voice-first apps start from an empty log, so their speed claims are measured against typing, not against a one-tap pre-filled set.

### Gaps
- I found no official confirmation either way for Strong, Fitbod, Alpha Progression, Whoop or Garmin. Searches returned nothing, which is not proof of absence.
- "GhostFit Core" price and "Huberbro" details are unverified. Repvoice and GhostFit Play pages did not render.
- Install or download numbers for any voice-first app: none found. Copper has 1 rating, and RepTalk has too few ratings to display, which suggests a tiny user base.

## 2. Pricing and free-use caps of voice features

### Takeaway
Voice is usually the paywalled or metered feature, because each log costs an LLM call. Typical caps are around 5 per day, 15–100 per month, or "weekly limits", with $9–13/month or about $40–110/year to remove them. A few apps (Sleet, and GhostFit per one source) give voice away free.

### Cited Findings
- **RepTalk.** Free tier has unlimited manual logging only. Starter gives 100 voice logs per month. Pro gives unlimited voice and "priority processing". Listed IAPs: $8.99, $64.99, $11.99 and $109.99 (period not labelled). Older v1.1.1 notes listed "15 voice credits every 30 days" free. There is a 7-day trial. — [App Store: RepTalk](https://apps.apple.com/app/id6759191361)
- **RepLog.** The free tier includes up to 5 voice logs per day. — [App Store: RepLog](https://apps.apple.com/us/app/replog-voice-workout-tracker/id6764242522) (from a search snippet)
- **Copper.** Premium costs $12.99/month or $39.99/year with a 14-day trial. "Free lifetime access" was offered to signups until "6/31/2026", an invalid date. — [App Store: Copper](https://apps.apple.com/us/app/coppers-corner/id6745196643)
- **GhostFit.** Free with "weekly limits" on voice logging, AI coach and AI food logging. "GhostFit Core" removes them, with a 7-day trial. This is contradicted by TuffWraps (a promoting retailer): core voice is free and $9.99/month Pro gives "unlimited voice commands". — [Google Play: GhostFit](https://play.google.com/store/apps/details?id=com.fytlog.app); [TuffWraps](https://www.tuffwraps.com/blogs/news/stop-typing-between-sets-how-voice-logging-changed-my-workouts)
- **RepMates.** The free tier includes hands-free voice logging with a 1,000-set cap. — [RepMates](https://www.repmates.com/)
- **Sleet.** Voice logging is free with "no subscription, paywall, or trial". — [Sleet blog](https://sleetgymtracker.com/blog/voice-logging-gym-tracker/)
- **Huberbro.** Voice logging requires a paid subscription. (Search snippet, unverified.)
- **Analogue: MyFitnessPal.** Voice Log is Premium-only ($79.99/year at launch, 30-day trial). — [AndroidGuys, Dec 2024](https://androidguys.com/news/myfitnesspal-introduces-voice-log-feature-for-faster-easier-food-tracking/)

### Inferences
- The market treats voice as a premium or AI feature. That fits this app's own freemium plan (AI in a paid "Plus" tier). The fact that several apps meter by count suggests per-log cloud cost matters to small developers.
- A per-day cap (5/day) fits a gym session badly: a single workout is 15–25 sets. A meaningful free taste would be per-session or per-week.

### Gaps
- No vendor discloses per-log cost or what share of users pay for voice.

## 3. Reception: reviews, forums, press, noise, earbuds, awkwardness, novelty, retention

### Takeaway
Independent evidence is thin. The voice-first apps have almost no public ratings, Reddit was unreachable, and I found no press reviews of voice workout logging. What exists is vendor claims, a handful of reviews, and evidence from dictation tools that noisy settings break voice. I found no usage or retention numbers for voice workout logging.

### Cited Findings
- Copper has a 5.0 average from 1 rating and no written reviews. — [App Store: Copper](https://apps.apple.com/us/app/coppers-corner/id6745196643)
- RepTalk "has not received enough ratings to display an overview". — [App Store: RepTalk](https://apps.apple.com/app/id6759191361)
- GhostFit has about 18 Play reviews. One calls voice-to-text logging "easy to use". — [Google Play: GhostFit](https://play.google.com/store/apps/details?id=com.fytlog.app) (search snippet)
- Liftly on Product Hunt: "No reviews yet", 7 upvotes. — [Product Hunt](https://www.producthunt.com/products/liftly-voice-powered-workout-logging/reviews)
- **Noise, vendor claims only.** Sleet claims the mic handles gym noise and that the live partial transcript lets users catch errors early. — [Sleet](https://sleetgymtracker.com/blog/voice-logging-gym-tracker/). RepTalk rejects "silent or noisy clips" rather than logging them. — [RepTalk](https://apps.apple.com/app/id6759191361)
- **Noise, independent (dictation, not gym).** A Wispr Flow App Store reviewer says it "works great in calm, quiet environments, but breaks in most everyday settings". — [App Store: Wispr Flow](https://apps.apple.com/app/id6497229487) (via search summary)
- **Parser failures in the wild.** GhostFit had to fix filler words like "hello" being saved as exercises. — [Google Play: GhostFit](https://play.google.com/store/apps/details?id=com.fytlog.app)
- **Testimonial (promotional).** A TuffWraps blog, "stop typing between sets: how voice logging changed my workouts", promotes GhostFit. TuffWraps is a gear retailer, so this is not independent. — [TuffWraps](https://www.tuffwraps.com/blogs/news/stop-typing-between-sets-how-voice-logging-changed-my-workouts)
- **Earbuds.** Workout Buddy's dependence on Bluetooth headphones shows Apple treating earbuds as the gym audio channel. Workout Buddy is output, though, not mic input. — [Tom's Guide](https://www.tomsguide.com/wellness/fitness-trackers/apple-watch-just-got-an-ai-fitness-coach-how-to-enable-workout-buddy-in-watchos-26)
- **Demand signal.** The Bevel feature request argues typing in the gym is a hassle. — [Bevel Canny](https://bevel.canny.io/feature-requests/p/describe-workout-ai-auto-capture)

### Inferences
- The number of apps (15+ found) against the near-absence of ratings suggests many builders and little demonstrated pull. Voice workout logging looks like a crowded indie experiment, not a proven habit. This is an inference from listings, not measured data.
- The incumbents' silence, and Hevy's stated "keep it simple" philosophy, suggest they do not yet see it as necessary.
- Social awkwardness and novelty decay are plausible risks, but I found no source measuring them. They should be validated (for example a small in-app experiment) rather than assumed.

### Gaps
- Reddit (r/fitness, r/weightroom, r/Hevy, r/strongapp) could not be fetched, and no threads surfaced in search.
- I found no press coverage (TechCrunch, The Verge, 9to5Mac) of voice workout logging specifically.
- I found nothing on usage after the novelty wears off, retention, or the share of sets logged by voice for any app.
- I found no source on AirPods or earbud mic quality for logging in gyms.

## 4. Wispr Flow and similar dictation tools: what makes them good, pricing, SDK/API, use inside other apps

### Takeaway
AI dictation tools are good because an LLM cleans up the text (punctuation, filler removal, rewriting), they learn custom vocabulary and context, and they respond quickly. None offers an embeddable mobile SDK that I could find. Aqua is the only one with its own speech-to-text API. Users can already dictate into any app's normal text fields, on iOS through a third-party keyboard that must bounce to its host app to turn the mic on, and on Android through a floating accessibility overlay. They produce *text*, though, not structured sets, so they help only with free-text fields such as exercise search, and give little help with numeric weight and reps fields.

### Cited Findings
**Wispr Flow**
- Platforms: macOS and Windows; an iOS third-party keyboard (June 2025); Android (February 2026). — [Wikipedia](https://en.wikipedia.org/wiki/Wispr_Flow); [TechCrunch, 2025-06-03](https://techcrunch.com/2025/06/03/wispr-flow-releases-ios-app-in-a-bid-to-make-dictation-feel-effortless)
- Funding: $30M Series A (June 2025), a $25M extension (November 2025), and a $280M Series B at a $2B valuation (August 2026). Company-reported figures: about 80% six-month retention, about 19% paying, 104 languages. — [Wikipedia](https://en.wikipedia.org/wiki/Wispr_Flow) (company-reported, unverified)
- Pricing (official, December 2026): Free $0 ("Limited words per week", no number given); Pro $15/month or $12/month billed annually; Growth $23–33 (or $18–26 billed annually); Enterprise custom. The page mentions no SDK. A "Meetings API" row is "–" on every plan. Pro and above include "MCP and app connectors". — [Wispr Flow pricing](https://wisprflow.ai/pricing)
- TechCrunch (2026-05-02) gives the free tier as 2,000 words/week on desktop and 1,000 words/month on iOS. — [TechCrunch](https://techcrunch.com/2026/05/02/the-best-ai-powered-dictation-apps-of-2025)
- **On iOS, the keyboard cannot use the mic directly.** Tapping "Start Flow" opens the Wispr app to begin a "Flow Session", then returns you to the previous app. Sessions can be lengthened to 1 hour or "never". Siri can't be used while Flow holds the mic. — [9to5Mac, 2025-06-30](https://9to5mac.com/2025/06/30/wispr-flow-is-an-ai-that-transcribes-what-you-say-right-from-the-iphone-keyboard/); [Wispr docs](https://docs.wisprflow.ai/iphone/faq)
- **Android works differently.** It is a floating button over apps, not a keyboard. It uses the Accessibility Service to insert text, needs Android 13+ and an internet connection, and was free on Android at launch. It has a reported paste bug where text doesn't insert. — [9to5Google, 2026-02-23](https://9to5google.com/2026/02/23/flow-dramatically-improves-android-voice-typing-without-replacing-gboard/); [Make Tech Easier](https://maketecheasier.com/wispr-flow-android/); [Fast Company](https://fastcompany.com/91499738/wispr-flow-dictation-android-gboard-alternatives); [Wikipedia](https://en.wikipedia.org/wiki/Wispr_Flow)
- 9to5Google says Android voice typing "is really good if you're using a Pixel, and pretty hit or miss everywhere else". — [9to5Google](https://9to5google.com/2026/02/23/flow-dramatically-improves-android-voice-typing-without-replacing-gboard/)
- Privacy: Wispr confirms the app can read keystrokes, which raised concern. — [Wikipedia](https://en.wikipedia.org/wiki/Wispr_Flow)
- API: an apis.io listing shows an api.wisprflow.ai covering auth, dictionary, teams, history and notes, which looks like account management, not embeddable dictation. — [apis.io](https://apis.io/providers/wisprflow-ai/) (third-party directory, unverified)

**Others** (TechCrunch, 2026-05-02, unless noted)
- **Superwhisper.** Choice of models (its own, Nvidia Parakeet, cloud or local). $8.49/month, $84.99/year, or $249.99 lifetime. The paid tier lets you bring your own AI API keys. Its iOS keyboard needs Full Access. — [TechCrunch](https://techcrunch.com/2026/05/02/the-best-ai-powered-dictation-apps-of-2025); [LumeVoice](https://lumevoice.com/blog/best-iphone-dictation-apps/)
- **Aqua Voice.** Low latency, phrase autofill. From $8/month billed annually, 1,000 free words/month. **Offers its own speech-to-text API for other apps.** Also has an iOS "AI Voice Keyboard" app: Pro $12.99, annual $119, free allowance a one-time 1,000 words (App Store figures differ from TechCrunch's). — [TechCrunch](https://techcrunch.com/2026/05/02/the-best-ai-powered-dictation-apps-of-2025); [App Store: Aqua Voice](https://apps.apple.com/app/id6759074969)
- **Willow.** An LLM expands short dictation. Pro $15/month. Unlimited AI dictation became free in its iOS keyboard (vendor-written Willow comparison pages are biased). — [TechCrunch](https://techcrunch.com/2026/05/02/the-best-ai-powered-dictation-apps-of-2025); [Digital Trends](https://www.digitaltrends.com/phones/you-no-longer-need-willows-pro-plan-for-unlimited-ai-dictation-on-your-iphone/)
- **Monologue.** Downloadable on-device model, tone that adapts per app. $10/month or $100/year. **Typeless:** 4,000 words/week free. **VoiceInk and Handy:** open source. **Dictato:** offline Parakeet, Whisper or Apple Speech Analyzer, claims 80 ms latency. — [TechCrunch](https://techcrunch.com/2026/05/02/the-best-ai-powered-dictation-apps-of-2025)

**Platform constraints (Apple)**
- iOS custom keyboards are replaced by the system keyboard in secure fields and in `UIKeyboardTypePhonePad` / `NamePhonePad` fields. Apps can reject all custom keyboards via `application:shouldAllowExtensionPointIdentifier:`. Keyboard extensions have "no access to the device microphone, so dictation input is not possible". Network access requires `RequestsOpenAccess` (Full Access). — [Apple Custom Keyboard guide (archived)](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html)

### Inferences
- Users could already use Wispr, Superwhisper, Willow or Aqua, or Apple and Google built-in dictation, in a React Native `TextInput` (exercise search, notes), as long as the app does not reject custom keyboards. For number-pad weight and reps fields this is clumsy: the user needs a keyboard switch plus app bouncing on iOS, and a numeric field gains little from LLM clean-up. It is also not a "say a whole set" experience.
- An app cannot embed Wispr Flow. Building it in-app means using platform speech recognition or a speech-to-text API (Aqua's API, or others not researched here) plus an LLM or rules parser. That is what the voice-first apps do (for example Sleet uses Gemini 2.5 Flash).
- What makes Wispr-class tools feel good maps onto workout logging as: (1) a custom vocabulary from the user's own exercise list, (2) cleaning up filler and self-correction ("80, no, 85"), and (3) low latency with a visible transcript.

### Gaps
- I did not research platform speech APIs (iOS SpeechAnalyzer/SFSpeechRecognizer, Android SpeechRecognizer, watchOS/Wear OS dictation) or their on-device or offline status. Those need versioned Apple, Android and Expo docs.
- I found no confirmation of whether Apple's built-in dictation mic appears on decimal-pad fields.
- Wispr's exact current mobile free cap is unclear: the official page gives no number, and sources say 1,000 words/month on iOS (TechCrunch) or other figures (aggregators).

## 5. Lessons from voice food logging (MyFitnessPal, MacroFactor, Cal AI)

### Takeaway
The mature analogue sits behind a paywall, needs an edit or confirm step, and has limited scope (MyFitnessPal cannot voice-log custom foods). Accuracy depends heavily on how specific the input is, and the best independent evidence (on AI *photo* logging) shows large systematic errors. MacroFactor, the trust-focused brand, has not shipped general voice meal logging (an AI photo beta with editable entries, and promised voice *search* on Apple Watch), which signals caution about accuracy.

### Cited Findings
- **MyFitnessPal Voice Log** launched in December 2024 for Premium iOS and Android users in the US, English only. — [PR Newswire](https://prnewswire.com/news-releases/say-it-log-it-myfitnesspal-unveils-voice-log-302329040.html); [AndroidGuys](https://androidguys.com/news/myfitnesspal-introduces-voice-log-feature-for-faster-easier-food-tracking/)
- The MyFitnessPal help center says Voice Logging requires Premium, English and app version 24.35.0+, and "cannot log custom 'My Food', 'My Recipes', or 'My Meals' items". — [MFP Support](https://support.myfitnesspal.com/hc/en-us/articles/30332897072269-Voice-Logging)
- Nutrola (a competitor) rates MyFitnessPal's voice parsing "Basic (one item at a time)". — [Nutrola](https://nutrola.app/en/blog/best-free-ai-voice-food-tracker-2026) (competitor-written)
- **MacroFactor.** The April 2025 update launched a MacroFactor AI photo-logging beta that builds *editable* entries from its own research-based database. It promised Apple Watch "search for foods with your voice", which is search, not spoken meal logging. — [MacroFactor, April 2025](https://macrofactor.com/mm-april-2025/)
- Sources conflict on MacroFactor voice. Nutrola says there is none as of August 2026, with only a Siri/Shortcuts workaround. Another source describes a "Describe" feature (unverified). — [Nutrola](https://nutrola.app/en/blog/why-does-macrofactor-not-have-voice-logging) (competitor-written); [MacroFactor review](https://www.fitness-tracking.com/reviews/macrofactor/)
- **Independent study (photo, not voice).** In a 102-meal controlled feeding study, Cal AI underestimated energy by a mean 345 kcal, the worst of the four apps tested, and all apps underestimated fat by about 30 g. — [Healio, 2026-08-04](https://www.healio.com/news/primary-care/20260804/ai-photobased-calorietracking-tools-underestimate-them-by-33); [Epocrates](https://www.epocrates.com/online/article/ai-calorie-counting-apps-miss-a-third-of-meal-calories)
- **Voice accuracy depends on specificity** (vendor self-test): 92.4% calorie accuracy with specific quantities, 78.1% for moderate detail, 54.3% for vague input. — [Nutrola](https://nutrola.app/en/blog/can-you-track-calories-accurately-with-just-your-voice-tested) (competitor self-published)

### Inferences
- Strength logging is a much easier parsing problem than food. The output space is small: an exercise from a known list plus integer reps and a weight. The input is usually explicit ("80 for 8"), with no portion estimation. The food lesson that specificity drives accuracy points the right way for workouts: the risk is in *matching the exercise name* and *units*, not in estimating numbers.
- The trust pattern carries over: show the parsed result, let the user edit, never save silently, keep scope narrow (MyFitnessPal excluded custom foods; a workout app may struggle with user-created custom exercises unless their names are passed to the parser), and match against the app's own database rather than letting the model invent entries (MacroFactor's approach).
- Food apps put voice behind Premium, which supports placing it in a paid AI tier.

### Gaps
- I found no independent accuracy test of MyFitnessPal or Cal AI *voice* logging, and no MyFitnessPal usage or retention data for Voice Log.
- MacroFactor's current (December 2026) voice status is unconfirmed from its own changelog.
