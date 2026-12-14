# AI coaching in wearable platforms, big fitness platforms and human/AI coaching apps (as of 2026-12-14)

Scope: Apple (Workout Buddy, Apple Intelligence health), Google (Fitbit / Google Health Coach, Fitbit Air), Garmin Connect+ (Active Intelligence), Whoop (Coach, AI workout generation, MotionTrace), Oura Advisor, Strava Athlete Intelligence, Samsung Health, Peloton IQ, MacroFactor Workouts, Future, Caliber, Ladder, ChatGPT Health. Dates are given where known. Items marked UNVERIFIED rest on a single secondary or competitor source.

## Q1. What each AI feature does concretely, where it appears (insight cards / chat / voice), LLM vs classic ML

### Takeaway
Platforms split into three surfaces: (a) **passive cards/summaries** (Strava post-activity text, Garmin Active Intelligence, Apple Health Insights tab and Readiness, Peloton weekly insights and Home suggestions), (b) **chat coaches** (Whoop Coach, Oura Advisor, Google Health Coach, ChatGPT Health), and (c) **voice in the workout** (Apple Workout Buddy, Peloton form cues). For strength training specifically, the most concrete features are workout or plan generation with suggested weights based on history and recovery (Whoop, Peloton, Google), camera-based rep counting and form cues (Peloton, Apple Movement Evaluations), and automatic exercise detection (Whoop MotionTrace). MacroFactor's strength app deliberately uses rule-based progression, not generative AI.

### Cited Findings

**Apple: Workout Buddy (watchOS 26, Sept 2025) and watchOS 27 / Apple Intelligence health (Sept 2026)**
- Workout Buddy is spoken audio in the Workout app. It gives a pre-workout "Pep Talk" about 13–16 s after the start (day of week, ring progress, training load, streaks), mid-workout milestones and lap splits, and a post-workout "walk-off" summary. Processing runs "either on the phone or in the cloud" (Private Cloud Compute), not on the watch. The voices are modelled on Fitness+ trainers. Headphones are required because Apple treats spoken stats from the watch speaker as a privacy issue. — [DC Rainmaker, Jul 2025](https://www.dcrainmaker.com/2025/07/apple-watchos-26-workout-beta-real-world.html)
- watchOS 26 requirements: an Apple Intelligence iPhone (15 Pro / 16 series) in range **and online for the whole workout**. It is turned on per sport profile. Supported types include traditional and functional strength training, though DC Rainmaker saw no strength-specific coaching. — [DC Rainmaker](https://www.dcrainmaker.com/2025/07/apple-watchos-26-workout-beta-real-world.html)
- watchOS 27 (released 14 Sept 2026): Workout Buddy no longer needs the iPhone nearby (it needs Wi-Fi or cellular instead), "uses more fitness data for motivational insights", and speaks English and Spanish. It still needs an Apple Intelligence iPhone and Bluetooth headphones. — [Apple Newsroom, 9 Sept 2026](https://apple.com/newsroom/2026/09/apple-advances-health-and-fitness-capabilities-using-apple-intelligence/)
- Sept 2026 Apple Intelligence health features:
  - **Readiness**: a daily 0–10 score with one of four recommendations (Recover / Pace Yourself / Ready / Go For It). It updates through the day and shows which factors drive it. Series 12 and Ultra 4 only.
  - **Insights tab** in Health: summaries that update through the day, plus "For You" recommendations.
  - **Movement Evaluations**: iPhone camera and Watch assess strength, flexibility, balance and VO2 max, with vision AI giving real-time audio and visual feedback, entirely on-device.
  - **Tailored Health Content and exercise plans** chosen "for their ability and needs".
  - Labs for $119. — [Apple Newsroom](https://apple.com/newsroom/2026/09/apple-advances-health-and-fitness-capabilities-using-apple-intelligence/)
- Apple's planned "Health+" AI coach service, which would give recommendations from personal data, was scaled back (Bloomberg via MacRumors, Feb 2026). Some components may be reused. — [MacRumors, 10 Feb 2026](https://www.macrumors.com/2026/02/10/google-fitbit-ai-health-coach-ios/). An earlier Wareable report had still expected Health+ in 2026. — [Wareable](https://www.wareable.com/apple/apple-quartz-health-plus-ai-coaching-service-2026-launch-rumor). Note that Apple shipped no chat coach; the AI arrives as cards, scores and voice.

**Google: Fitbit Personal Health Coach, now Google Health Coach**
- Public preview opened 28 Oct 2025 for US Fitbit Premium users on Android. — [Google blog](https://blog.google/products/fitbit/personal-health-coach-public-preview/); [TechCrunch, 27 Oct 2025](https://techcrunch.com/2025/10/27/fitbits-revamped-app-with-gemini-powered-health-coach-rolls-out-to-premium-users/)
- How it works: a Gemini-based "24/7 digital advisor". Onboarding is a 5–10 minute conversation about goals. Insights then arrive **in the morning, after workouts and before bed**. It generates workout plans, analyses sleep, and offers a chatbot for questions. It expanded to iOS and to the US, UK, CA, AU, NZ and SG on 10 Feb 2026. — [MacRumors](https://www.macrumors.com/2026/02/10/google-fitbit-ai-health-coach-ios/)
- Reviewers report that plan generation took about 20 minutes. — [Yahoo/Tom's Guide via search](https://tech.yahoo.com/ai/gemini/articles/just-tried-google-gemini-ai-151002396.html)
- May 2026: the Fitbit app was rebranded **Google Health**, the Coach launched globally on 19 May, and the $99 screenless **Fitbit Air** band launched as hardware built around the coach. — [TechCrunch, 7 May 2026](https://techcrunch.com/2026/05/07/googles-9-99-per-month-ai-health-coach-launches-may-19/); [Wareable](https://www.wareable.com/fitbit/fitbit-air-official-announcement-price-features-release-date)
- The Coach can base a fitness plan around the user's sleep schedule. — [9to5Google, 28 May 2026](https://9to5google.com/2026/05/28/fitbit-air-review/)
- IDC notes that the Health Coach does not yet share context with the general Gemini assistant. — [IDC, 28 May 2026](https://www.idc.com/resource-center/blog/googles-fitbit-air-and-google-health-the-software-platform-play-that-matters-more-than-the-hardware/)

**Garmin: Connect+ "Active Intelligence" (Mar 2025)**
- Garmin's manual describes "AI insights about your data and activities", shown as text insights in the Connect app. There is no chat interface. — [Garmin manual](https://www8.garmin.com/manuals/webhelp/GUID-5D183A14-BB43-4A9B-B441-5F824214CE40/EN-US/GUID-476303CC-9A30-4D97-B3E2-978EAE76647B.html); [Android Central](https://www.androidcentral.com/wearables/new-garmin-connect-plus-subscription-adds-active-intelligence-beta-enhanced-smarts)
- No official chat Q&A had been added as of the latest results. A third-party "Garmin Chat Connector" that pipes Garmin data into ChatGPT and Claude as a custom connector emerged instead and grew to 38 data tools. — [Wareable](https://www.wareable.com/garmin/garmin-chat-connector-simplifies-your-watch-data-into-a-conversation); [Notebookcheck](https://www.notebookcheck.net/Without-Connect-Garmin-Chat-Connector-offers-strong-contextual-insights.1263277.0.html)

**Whoop: Coach, AI workout generation, MotionTrace**
- WHOOP Coach is an OpenAI-powered chat in the app (announced Sept 2023). — [WHOOP](https://www.whoop.com/at/en/thelocker/whoop-unveils-the-new-whoop-coach-powered-by-openai/); [Business Wire](https://www.businesswire.com/news/home/20230926899032/en)
- April 2026, "AI Workout Generation" in Strength Trainer: the user states goals, equipment, muscle groups or limitations. The AI returns a structured workout with exercises, sets, rep ranges and **suggested weights from past performance**, factoring in recent lifting history, volume trends and the current **Recovery score**. Strength Trainer also shows volume, history and PRs per exercise. — [Wareable](https://www.wareable.com/fitness-trackers/whoop-coach-ai-strength-trainer-workout-builder-update); [WHOOP 2026 what's new](https://www.whoop.com/us/en/thelocker/2026-whats-new/) (WHOOP page 403'd on fetch; content from search snippet)
- Whoop acquired Motra to power **MotionTrace**, which automatically recognises hundreds of strength exercises and counts sets and reps without manual logging. — [Wareable](https://www.wareable.com/wearable-tech/whoop-motiontrace-motra-acquisition-automatic-rep-tracking-feature); [Business Wire via TT](https://via.tt.se/pressmeddelande/4665028/whoop-unveils-the-future-of-strength-training-with-whoop-motiontrace-automatic-exercise-detection?lang=en)
- The Coach has **memory**: one user said it remembered they were sick and sent follow-up check-in notifications over the next days. Screenshots show unprompted messages, e.g. asking whether the user was skipping a workout. A "Daily Outlook Beta V2.0" exists. Whoop's May 2026 release said its AI combines "24/7 biometric data with the context you share about your goals and routines". — [Gear Patrol, 6 Jul 2026](https://www.gearpatrol.com/fitness/whoop-ai-reddit-user-feedback-pros-cons/)
- Invite-only AI Beta Program for heavy Coach users. — [Gadgets & Wearables, Feb 2026](https://gadgetsandwearables.com/2026/02/22/whoop-ai-beta/)

**Oura Advisor (rolled out to Gen3 / Ring 4 members in 2025)**
- A chat assistant. Readiness insight messages invite the user to "dig into" their data in conversation, and users can set the **check-in frequency** and the tone. — [Oura blog](https://ouraring.com/blog/oura-advisor); [How to use Oura Advisor](https://ouraring.com/blog/how-to-use-oura-advisor/)
- Answers are personalised for questions about Oura data. General topics (e.g. women's health, heart health) are answered without personal data. — [Oura blog](https://ouraring.com/blog/oura-advisor)
- At hands-on time it could only see the past 7 days of metrics. — [Android Authority](https://androidauthority.com/oura-advisor-hands-on-3472107)
- Oura also offers "personalized plans" via Advisor. — [Oura blog](https://ouraring.com/blog/ko/personalized-plans-with-oura-advisor/)

**Strava: Athlete Intelligence (beta Oct 2024, out of beta 2025)**
- Generated text summaries **on each activity page** explain how the activity went (relative effort against the last 30 days). The feature is reactive: no plans and no target paces. — [Android Central interview, 9 Mar 2025](https://www.androidcentral.com/apps-software/strava-interview-athlete-intelligence-inaccurate-gps-race-leaderboards-and-more)
- Users can rate each summary as very helpful, somewhat helpful, unhelpful or offensive, or hide the summaries. Mobile only, subscribers only. — [Strava support](https://support.strava.com/en-us/articles/15401629)
- Strava's CTO said the company is building custom models rather than only prompting a general LLM. — [Android Central](https://www.androidcentral.com/apps-software/strava-interview-athlete-intelligence-inaccurate-gps-race-leaderboards-and-more)
- Added virtual run/ride, power and segment analysis. — [T3](https://www.t3.com/active/strava-rolls-out-fresh-updates-to-one-of-my-favourite-ai-powered-features-as-well-as-others)
- "Instant Workouts" suggest next sessions through personalised cards and routes, drawing on Runna. — [BikeRadar](https://www.bikeradar.com/news/strava-instant-workouts)
- Runna (owned by Strava) says its plans are **not** created by AI. — [the5krunner, 28 Sept 2026](https://the5krunner.com/2026/09/28/is-runna-ai/)
- UNVERIFIED: a July 2026 Strava partnership integrating Claude. — [Medcom.id](https://www.medcom.id/teknologi/news-teknologi/ybJdagBK-di-strava-ada-integrasi-claude-pengalaman-komunitas-lebih-kuat)

**Samsung Health**
- Its coaching features are algorithmic programmes, not LLM chat:
  - **Running Coach** builds a programme from a survey plus a 12-minute run test.
  - **Bedtime Guidance** uses 3 nights of sleep data (circadian rhythm / sleep pressure).
  - **Sleep Coaching** adjusts weekly. — [Samsung Health US](https://www.samsung.com/us/samsung-health/); [Samsung Newsroom MY 2026](https://news.samsung.com/my/samsung-health-makes-sleep-coaching-easier-to-start-and-tailors-weekly-guidance)
- Device eligibility for Running Coach conflicts across Samsung's own releases: Watch7+ (US 2025), Ultra+ (UK 2025), Watch8+ (MY 2026). — same sources plus [Samsung UK](https://news.samsung.com/uk/great-health-begins-with-galaxy-watch)

**Peloton IQ (1 Oct 2025)**
- Peloton's own blog never uses the word "AI". It calls these "intelligent features". — [Peloton](https://www.onepeloton.com/blog/what-is-peloton-iq)
- Proactive surfaces:
  - performance estimates before cardio classes
  - **weekly insights** on the Profile page with next steps
  - daily recommendations on Home
  - real-time form cues (frequency adjustable or off)
- On-demand surfaces:
  - goal-based weekly **plan generation**
  - a workout generator (by muscle group, time, equipment)
  - "OK Peloton" voice commands (command-style, not chat)
- Strength features: camera **rep tracking** and total volume across 2,000+ classes; **suggested weights** that rise or fall based on reps and form, using a user-entered "weight rack"; strength benchmarking over repeat workouts. Camera features need the Cross Training Bike+, Tread+ or Row+. — [Peloton](https://www.onepeloton.com/blog/what-is-peloton-iq); [Peloton strength](https://www.onepeloton.com/blog/peloton-iq-strength-training-features)

**MacroFactor Workouts (launched Jan 2026)**
- A strength and hypertrophy logger. Its "smart progression" is explicitly **rule-based logic, not generative AI**, per MacroFactor's own page. — [MacroFactor Workouts](https://macrofactor.com/workouts/); [MacroFactor Jan 2026 newsletter](https://macrofactor.com/mm-jan-2026/); [GainFrame review](https://gainframe.app/blog/macrofactor-workouts-review/)
- April 2026 added a reps-first set-to-set adjustment setting, and Live Activities went into beta. — [MacroFactor Apr 2026](https://macrofactor.com/mm-april-2026/)

**ChatGPT Health (OpenAI, 7 Jan 2026)**
- A separate Health space in ChatGPT that can read Apple Health (movement, sleep, activity) on iOS. Partner connectors: MyFitnessPal, Peloton, Weight Watchers, AllTrails, Function, Instacart. Data from Whoop, Oura, Garmin and Strava arrives only via Apple Health, and "some proprietary scores may not transfer". — [OpenAI](https://openai.com/index/introducing-chatgpt-health/); [9to5Mac](https://9to5mac.com/2026/01/07/apple-health-integration-launches-in-new-chatgpt-health-feature/); [OpenAI help](https://help-lb.openai.com/en/articles/20001036-health-in-chatgpt)
- A later page says "Health in ChatGPT" is launching to US users 18+ on web and iOS. The rollout timeline is inconsistent across sources. — [OpenAI](https://openai.com/index/health-in-chatgpt/)

### Inferences
- In strength training, the AI that ships at scale does three jobs: **remove logging effort** (Whoop MotionTrace, Peloton camera reps), **set the next load** (Whoop suggested weights, Peloton suggested weights, MacroFactor rule-based progression), and **adjust to recovery** (Whoop Recovery-aware generation, Apple Readiness). Chat sits on top as an optional layer.
- Apple, Peloton and MacroFactor all avoid chat-first designs and present AI as scores, cards, voice or "intelligent features". Google, Whoop and Oura lead with chat.
- Users are already sending wearable data into general LLMs (ChatGPT Health, the Garmin Chat Connector). A small app can therefore rely on those for open-ended Q&A, for example by writing to Apple Health / Health Connect, and does not need its own chatbot.

### Gaps
- Nike Training Club and Apple Fitness+ AI features were not researched. I found nothing indicating notable AI coaching in either.
- Samsung: I found no evidence of a Gemini or LLM health chat in Samsung Health as of Dec 2026. I did not search exhaustively.
- I could not verify the current Whoop Daily Outlook behaviour or the "Strength Trainer Trends" status, where coverage conflicts.
- Whether Workout Buddy in watchOS 27 now gives strength-specific cues: Apple's release does not say.

## Q2. Pricing: is AI bundled or sold separately?

### Takeaway
AI is almost always bundled into an existing subscription, not sold as an add-on: Whoop, Oura, Strava, Peloton and Fitbit/Google Premium all do this. Garmin is the exception: it put AI behind a **new** paywall on top of a previously free app, and drew the most backlash. Apple's AI is free with hardware for now, but Apple has signalled future fees for expanded server-side use. Google Health ties the coach to Google AI Pro/Ultra bundles.

### Cited Findings
- **Google Health Premium / Coach**: $9.99/mo or $99/yr (up about $19/yr from Fitbit Premium's $79.99). Fitbit Air ($99) includes 3 months. Google AI Pro and Ultra subscribers get it at no extra cost. — [TechCrunch](https://techcrunch.com/2026/05/07/googles-9-99-per-month-ai-health-coach-launches-may-19/); [Wareable](https://www.wareable.com/fitbit/fitbit-air-official-announcement-price-features-release-date); [9to5Google](https://9to5google.com/2026/05/28/fitbit-air-review/)
- **Garmin Connect+**: $6.99/mo or $69.99/yr after a 30-day trial. Garmin says the free experience "is not going away". — [Android Central](https://www.androidcentral.com/wearables/new-garmin-connect-plus-subscription-adds-active-intelligence-beta-enhanced-smarts); [TechRadar](https://www.techradar.com/health-fitness/garmin-adds-premium-garmin-connect-tier-with-ai-features-but-promises-your-free-experience-is-not-going-away)
- **Whoop**: every membership tier includes Coach. Peak is $239/yr and Life $359/yr; I could not confirm the One price for the US. — [WHOOP membership](https://whoop.com/us/en/membership/); [Engadget](https://engadget.com/2242774/most-expensive-whoop-membership-life-why-pay/)
- **Oura Advisor**: included in the Oura Membership. UNVERIFIED price of $5.99/mo from a third-party blog. — [US Mobile blog](https://www.usmobile.com/blog/oura-advisor-ai/)
- **Strava Athlete Intelligence**: subscribers and free-trial users only. — [Strava support](https://support.strava.com/en-us/articles/15401629)
- **Peloton IQ**: needs an All-Access Membership; some features require a "Personalized Experience" toggle. The blog gives no price. — [Peloton](https://www.onepeloton.com/blog/what-is-peloton-iq). Engadget criticises "mandatory monthly fees" with the Cross Training hardware. — [Engadget](https://engadget.com/2227813/peloton-cross-training-bike-plus-ai-tracking-camera-review)
- **Apple**: Workout Buddy and the Health features ship free with watchOS 27 / iOS 27. Apple notes that server-side Apple Intelligence features have daily limits and that "Expanded access to such features will be available for a fee in the future." — [Apple Newsroom](https://apple.com/newsroom/2026/09/apple-advances-health-and-fitness-capabilities-using-apple-intelligence/)
- **MacroFactor Workouts**: $11.99/mo, $47.99 per 6 months, $71.99/yr (CA App Store listing). — [App Store](https://apps.apple.com/ca/app/id6737156524)
- **ChatGPT Health**: no separate price found; it is part of ChatGPT. — [OpenAI](https://openai.com/index/introducing-chatgpt-health/)

### Inferences
- The norm is "AI as part of the premium tier", not a standalone AI SKU. Garmin shows that charging for thin AI insights on top of a formerly free app damages goodwill.
- Price anchors for a paid AI tier: $6.99 (Garmin), about $10 (Google) and about $12 (MacroFactor) per month. Human coaching sits at $129–$399 per month (see Q5).

### Gaps
- No public figures on how many people subscribe because of AI features (for example Garmin Connect+ conversion or Google Health Premium uptake).

## Q3. Reception: praise, criticism, engagement or retention data

### Takeaway
Reception is lukewarm to negative wherever AI **restates data the user already sees** (Garmin, early Strava) or **makes up facts** (Whoop, Google, Workout Buddy splits). Praise goes to concrete, effort-saving or contextual features: Peloton rep counting and form cues, Whoop plans and memory, Oura's data-grounded advice, and Workout Buddy's post-workout recap. Strength training is where Workout Buddy was weakest. The only engagement numbers are company-reported.

### Cited Findings

**Apple Workout Buddy**
- Macworld (26 Aug 2025) said that in strength sessions it "didn't give me a pre-workout pep talk, didn't mark my heart rate or time milestones", called this a "total absence during weights sessions", and said it "doesn't feel like the headline feature Apple made it out to be". — [Macworld](https://www.macworld.com/article/2888428/ive-been-using-watchos-26-for-months-its-not-ready-for-your-apple-watch.html)
- TechRadar's writer could not get it to work with Traditional Strength Training for a long time and turned it off. — [TechRadar](https://www.techradar.com/health-fitness/i-tried-watchos-26s-workout-buddy-but-had-to-turn-it-off-heres-why) (headline and search snippet only; the body was not retrieved)
- DC Rainmaker found invented numbers: a 16-day ring streak when his was 307 days, and an 11 km split announced at "47 minutes" when the timer read 62. He judged the post-workout summaries the most accurate part, while the mid-workout talk felt "rushed and error-prone": "I just want to see some of the obvious errors removed." He wanted blunter, more critical voice options. — [DC Rainmaker](https://www.dcrainmaker.com/2025/07/apple-watchos-26-workout-beta-real-world.html)
- BGR found it "really helpful during strength training workouts", but left because of the iPhone requirement. AOL's tester said strength sessions get time, calories and heart rate read out. — [BGR](https://bgr.com/2048525/watchos-26-workout-buddy-ai-features-disappointing); [AOL](https://www.aol.com/sick-solo-workouts-apple-watch-164800764.html) (via search snippets)

**Google Health Coach**
- 9to5Google called the Air "a near-perfect fitness tracker with an imperfect AI Health Coach". The Coach forgot a logged workout and recalled it only after a screenshot. It fabricated a six-mile run and a 15-minute kickboxing session (the latter took over 24 hours to remove). It called variable squat heart rate "steady" and misdescribed weekly tracking. Quote: "it can feel weird to have a chatbot simply making things up about your weight, your body, or your activity level." The reviewer felt there was not "enough rock-solid data here to justify the extra monthly subscription." — [9to5Google, 28 May 2026](https://9to5google.com/2026/05/28/fitbit-air-review/)
- Engadget rated the Air 8.8/10. Droid Life cites "early Google Health app growing pains". — [Engadget](https://engadget.com/2180910/fitbit-air-review-google-health-ai-coach-testing); [Droid Life](https://www.droid-life.com/2026/05/30/review-fitbit-air-is-really-great-for-99/)
- The preview app dropped existing features (menstrual, nutrition and water logging, stress and cardio fitness scores). — [PhoneArena](https://www.phonearena.com/news/fitbit-is-launching-a-brand-new-experience-for-those-who-want-more-from-a-fitness-tracker-app_id175097)

**Garmin Active Intelligence**
- It repeats what In Focus charts, watch fields and Glances already show. — [Android Central hands-on](https://www.androidcentral.com/wearables/garmin/garmin-connect-plus-in-depth-hands-on-much-more-than-an-ai-unfortunately)
- It found a trend only once in three weeks. — [Digital Citizen](https://www.digitalcitizen.life/garmin-connect-plus-review/)
- It read average pace rather than the run's breakdown. — [Tom's Guide](https://www.tomsguide.com/wellness/smartwatches/i-tried-garmin-connect-for-a-week-heres-3-things-i-like-and-3-i-dislike)
- TechRadar called it "hilariously bad" and, after a month, "useless". Its Reddit examples included plain arithmetic, such as steps remaining to goal. — [TechRadar](https://techradar.com/health-fitness/smartwatches/garmins-new-subscription-ai-feature-is-hilariously-bad-so-far); [TechRadar NL](https://global.techradar.com/nl-nl/health-fitness/smartwatches/ik-gebruikte-een-maand-garmin-connect-en-active-intelligence-is-helemaal-nergens-goed-voor)
- the5krunner (Apr 2026), a year in: "Still Not Worth It", with thin insights restated. — [the5krunner](https://the5krunner.com/2026/04/20/garmin-connect-plus-review/)
- Garmin forum: "nothing more than 'Insights' was before". — [Garmin forums](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-mobile-andriod/408243/connect-plus-is-a-joke-garmin-moved-that-comment-before-to-make-it-less-visible/1919473)
- Digital Citizen sees the most value for newer users. — [Digital Citizen](https://www.digitalcitizen.life/garmin-connect-plus-review/)

**Whoop Coach**
- Hallucinations reported by users:
  - the chat admitted "I crossed a line: I invented 'more awake last night' without data"
  - a fabricated hike elevation
  - logged caffeine or alcohol the user never had
  - wrongly assumed the user was sick, after which that user stopped using it
  - a 41-minute session reported as 41 hours — [Gear Patrol, 6 Jul 2026](https://www.gearpatrol.com/fitness/whoop-ai-reddit-user-feedback-pros-cons/); [WHOOP community](https://www.community.whoop.com/t/ai-hallucinations/13313)
- Community threads: "The new WHOOP Coach feels very different – and not in a good way", "Whoop Coach AI is Getting Worse", "Turn off AI coach?". — [WHOOP community](https://www.community.whoop.com/t/the-new-whoop-coach-feels-very-different-and-not-in-a-good-way/15960); [WHOOP community](https://www.community.whoop.com/t/whoop-coach-ai-is-getting-worse/16360); [WHOOP community](https://www.community.whoop.com/t/turn-off-ai-coach/15206)
- Whoop staff replied that the behaviour "isn't the experience we want". — [WHOOP community](https://www.community.whoop.com/t/ai-hallucinations/13313)
- Praise: "Whoop AI is adding real value", "create a weekly plan based on my goals and current metrics", jet-lag plans, and memory-driven check-ins. — [Gear Patrol](https://www.gearpatrol.com/fitness/whoop-ai-reddit-user-feedback-pros-cons/)
- Users have asked for a "True AI Strength Coach, Better Workout Flow, and Weight Tracking". — [WHOOP community](https://www.community.whoop.com/t/request-true-ai-strength-coach-better-workout-flow-and-weight-tracking/15450)

**Oura Advisor**
- Android Authority: "a useful tool with high potential" with "useful, simple takeaways", limited by the 7-day data window. — [Android Authority](https://androidauthority.com/oura-advisor-hands-on-3472107)
- Oura's own figures (company-reported): over 1M messages in testing, and 60% of testers used it at least weekly. — [Oura blog](https://ouraring.com/blog/oura-advisor)
- Oura's support page warns it "can occasionally generate unexpected responses". — [Oura support](https://support.ouraring.com/hc/en-us/articles/39512345699219/)

**Strava Athlete Intelligence**
- Strava says "80+% of users say that Athlete Intelligence is very helpful" (in-app ratings, Mar 2025, company-reported). Accuracy is limited by GPS data; 72% of activities come from phones. — [Android Central](https://www.androidcentral.com/apps-software/strava-interview-athlete-intelligence-inaccurate-gps-race-leaderboards-and-more)
- A Cycling Weekly columnist called it "pointless". — [Cycling Weekly](https://cyclingweekly.com/news/strava-says-its-new-ai-feature-is-not-a-novelty-but-i-think-its-pointless)
- Forum users looked for ways to opt out. — [Singletrack](https://singletrackworld.com/forum/bike-forum/strava-athlete-intelligence/)
- It was meme'd at launch. — [Fortune](https://dc.fortune.com/2024/10/11/strava-app-artificial-intelligence-fitness-athletic-memes/)

**Peloton IQ**
- Engadget (8.1/10) praised real-time form correction and rep counting, but criticised price and fees, and that tracking covers only strength and core classes. — [Engadget](https://engadget.com/2227813/peloton-cross-training-bike-plus-ai-tracking-camera-review)
- TechRadar: AI rep-tracking "feels like a personal trainer is pushing me all the way". — [TechRadar](https://techradar.com/features/pelotons-ai-rep-tracking-feature-feels-like-a-personal-trainer-is-pushing-me-all-the-way)
- No independent accuracy testing was found.

**MacroFactor Workouts**
- Mixed store reviews: "absolutely nailed it" versus "really overwhelming to sort through" and "will be returning to my prior app". — [App Store](https://apps.apple.com/app/id6737156524); [Google Play](https://play.google.com/store/apps/details?id=com.sbs.train)

**Consumer sentiment**
- Only 10% of consumers globally prefer AI workout guidance over a human coach (Les Mills 2026 Global Fitness Report, as cited by Athletech). — [Athletech News](https://athletechnews.com/future-pulls-the-plug-on-ai-personal-training-commits-to-human-coaches/)
- In Feb 2026 the WSJ reported physical therapists seeing Runna-related injuries. This concerns adaptive plans in general, not LLMs. — [the5krunner](https://the5krunner.com/2026/09/28/is-runna-ai/)

### Inferences
- The two failure modes that recur across products are **restating** (it tells me what I already see) and **fabrication about the user's own body or log**. The second damages trust more in health and fitness than in other areas, because the user knows the ground truth.
- Accuracy matters more than tone: DC Rainmaker praised the post-workout recap, which rests on finished, known numbers, over the live pep talk.
- Strength training is underserved by the big platforms' AI. Workout Buddy's strength support was absent or thin, Whoop users ask for a "true AI strength coach", and Peloton's strength AI needs $3k+ camera hardware. That leaves room for a dedicated logger.

### Gaps
- No public retention or engagement data tied to AI from Apple, Google, Garmin, Whoop or Peloton. The only numbers are Oura's and Strava's self-reported ones above.
- I found no App Store review analysis specific to the AI features.

## Q4. Stated lessons on proactive vs on-demand AI, explanations and trust

### Takeaway
Few companies state lessons outright. The design moves themselves send signals:
- Strava keeps AI reactive and rateable, and moves to custom models grounded in longer history.
- Oura lets users set check-in frequency and tone.
- Apple ships explanations ("which factors drive the score") and keeps AI as scores and voice, with no chat.
- Peloton avoids the word "AI" and makes cues adjustable or off.
- MacroFactor says outright that its progression is rules, not generative AI.
- Future abandoned its AI coach after member feedback.
Reviewers consistently ask for accuracy over personality, longer-horizon context, and an off switch.

### Cited Findings
- Apple's Readiness "updates throughout the day and shows which factors drive the score" (explanation built in), with four plain-language recommendations. — [Apple Newsroom](https://apple.com/newsroom/2026/09/apple-advances-health-and-fitness-capabilities-using-apple-intelligence/)
- Oura lets members set **how often Advisor reaches out** and its tone, and frames proactive Readiness messages as invitations into chat. — [Oura blog (DE)](https://ouraring.com/blog/de/oura-advisor/); [Oura blog](https://ouraring.com/blog/oura-advisor)
- Strava: per-summary helpfulness ratings and the ability to hide summaries. Its CTO is building custom models using each user's longer history and goals rather than only prompting a general LLM. — [Strava support](https://support.strava.com/en-us/articles/15401629); [Android Central](https://www.androidcentral.com/apps-software/strava-interview-athlete-intelligence-inaccurate-gps-race-leaderboards-and-more)
- Peloton never calls IQ "AI", presenting "intelligent features". Form-cue frequency can be adjusted or turned off. — [Peloton](https://www.onepeloton.com/blog/what-is-peloton-iq)
- MacroFactor states that smart progression is "rule-based logic, not generative AI". — [MacroFactor](https://macrofactor.com/workouts/)
- Runna likewise says its plans are not created by AI. — [the5krunner](https://the5krunner.com/2026/09/28/is-runna-ai/)
- Gear Patrol's conclusion: Whoop needs to reduce hallucinations and "clearly communicate the limits of AI-generated advice". — [Gear Patrol](https://www.gearpatrol.com/fitness/whoop-ai-reddit-user-feedback-pros-cons/)
- Google gathers feedback in public preview. IDC flags the coach's lack of shared context with Gemini as a gap. — [Google blog](https://blog.google/products/fitbit/personal-health-coach-public-preview/); [IDC](https://www.idc.com/resource-center/blog/googles-fitbit-air-and-google-health-the-software-platform-play-that-matters-more-than-the-hardware/)
- Apple requires headphones for Workout Buddy because spoken stats are a privacy concern. — [DC Rainmaker](https://www.dcrainmaker.com/2025/07/apple-watchos-26-workout-beta-real-world.html)
- OpenAI: Apple Health data in ChatGPT Health is not used for training or ads, and the app asks permission before using it. — [OpenAI help](https://help-lb.openai.com/en/articles/20001036-health-in-chatgpt)
- Future cancelled its AI coaching product after "trying it and hearing member feedback". — [Athletech News](https://athletechnews.com/future-pulls-the-plug-on-ai-personal-training-commits-to-human-coaches/)
- Oura Advisor's 7-day data window drew criticism. — [Android Authority](https://androidauthority.com/oura-advisor-hands-on-3472107)
- Garmin users ask for trends that are not visible elsewhere. — [Digital Citizen](https://www.digitalcitizen.life/garmin-connect-plus-review/)

### Inferences
- Lessons for a strength logger:
  - Proactive AI must clear a high bar of novelty, meaning it says something not already on screen.
  - It should anchor on exact logged numbers (sets, reps, kg), where fabrication is easy to catch and fatal.
  - It should show its basis ("because your last 3 sessions…") and come with a frequency or off control.
- "Quiet" AI that does work (suggests the next weight, pre-fills a session, auto-detects or counts reps, writes a recap after the workout) gets warmer reception than chat that interprets data.
- Marketing such work as rules, not "AI", is a deliberate trust choice by MacroFactor, Peloton and Runna.

### Gaps
- I found no first-party post-mortem or blog quantifying proactive versus on-demand engagement from any of these companies.
- Whoop and Google have not published lessons on their notification or check-in cadence.

## Q5. Hybrid human + AI coaching (Future, Caliber, Ladder): what the AI does vs the human, and prices

### Takeaway
In 2026 the human-coach apps moved **away** from member-facing AI:
- **Future** split off an AI product in Feb 2026, then scrapped it in June 2026. It keeps AI as a coach-side tool only.
- **Caliber** and **Ladder** sell human-written programming. AI, where present, handles peripheral logging such as Ladder's nutrition photos and text.
Human coaching costs $129–$399 per month (Future) or about $200 per month (Caliber premium). Team programmes such as Ladder cost about $30 per month.

### Cited Findings
- **Future**: Feb 2026 split into two products, including a free AI beta. In June 2026 it decided "not to move forward with launching that product" after member feedback. New tiers are Core at $129/mo (plan, weekly check-ins, a monthly 1:1 call, a DEXA scan, weekly food-log review) and Premium at $399/mo (daily check-ins, weekly calls, 2 DEXA scans, a dietitian, 50+ labs). — [Athletech News, 19 Jun 2026](https://athletechnews.com/future-pulls-the-plug-on-ai-personal-training-commits-to-human-coaches/)
- **Future**: classic price about $199/mo. "Assistant Coach AI" is a coach-side tool, and as of Sept 2026 members get no AI coach. UNVERIFIED, from a competitor (SensAI). — [SensAI](https://www.sensai.fit/blog/future-app-review-2026)
- **Caliber**: a free self-guided app plus paid 1:1 human coaching, described as "expert human coaching with not a bot in sight". Premium is about $200/mo, or about $2,400/yr in SensAI's table. UNVERIFIED. — [Tom's Guide](https://www.tomsguide.com/news/forget-chatgpt-this-workout-app-lets-you-text-your-personal-trainer-247); [SensAI](https://www.sensai.fit/blog/future-app-review-2026)
- **Ladder**: "coach-designed and program-based, not algorithm-generated". A coach writes the weekly plan for a whole team, with no per-member customisation. Team Chat with the coach comes on all plans, and 1:1 Coach Chat on ELITE. iOS only as of Apr 2026. — [Ladder llms.txt](https://www.joinladder.com/llms.txt); [App Store](https://apps.apple.com/us/app/-/id1502936453)
- **Ladder** AI is confined to nutrition (Smart Log estimates macros from text or photo). PRO costs $29.99/mo or $179.99/yr. UNVERIFIED, from competitor SensAI. — [SensAI Ladder review](https://www.sensai.fit/blog/ladder-app-review-2026)
- **Whoop** added on-demand clinician access (May 2026), pairing AI with human experts. — [Gear Patrol](https://www.gearpatrol.com/fitness/whoop-ai-reddit-user-feedback-pros-cons/)

### Inferences
- The premium human-coaching market treats a human relationship as the product and AI as back-office help for coaches. Future's reversal is the clearest public signal that an AI stand-in for a coach did not satisfy paying members.
- For a logger app, a "Coach" tier for human trainers (as in the user's plans) fits a defensible pattern: AI helps the trainer (summaries of a client's logs, flagged stalls) rather than replacing them.

### Gaps
- I found no first-party Caliber or Ladder pricing pages. The figures are from secondary or competitor sources.
- I could not confirm whether Caliber added any AI features in 2025–2026.
- Future's AI beta's actual features and its usage data were never published.
