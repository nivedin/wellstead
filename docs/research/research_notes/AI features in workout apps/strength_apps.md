# AI and algorithmic features in dedicated strength / gym-logging apps (as of December 2026)

Scope note: research run 2026-12-14. Reddit could not be fetched directly (the fetch tool is blocked from reddit.com) and web search returned no Reddit threads for the targeted queries, so Reddit sentiment is a gap; reception below comes from App Store listings, Trustpilot/forum aggregates, and reviewer sites. Many 2026 "review" pages are published by competing apps (SensAI, Liftosaur, Arvo, GhostFit, GymGod, Hardy, Alzo, Dr. Muscle); they are flagged where used. "JuxtaFit" could not be found anywhere (see Gaps).

## Q1. Per app: which features are AI/algorithmic, LLM vs rules/ML, and where they appear in the flow

### Takeaway
Almost every established strength app's "smart" layer in Dec 2026 is deterministic rules (double/linear progression, e1RM-based targets, feedback-driven volume) shown inline on the set row or as an onboarding-generated plan. LLMs appear mostly at the edges: Hevy and Liftosaur expose data to Claude/ChatGPT via connectors/MCP rather than building an in-app chat; Dr. Muscle has a human-reviewed AI chat; Fitbod announced a "Coach Chat" and "Workout Insights" (the "why" behind a suggestion); and the LLM-first chat coaches (SensAI, Ray, Arvo, TalktoFit) are newer, small apps. Gravl is the most "subtle AI" example: rules for progression plus LLM/vision used for utility jobs (import workouts from Instagram/TikTok/photos/PDF, scan a machine's weight range from a photo, form check) and a tap-to-see "why this weight".

### Cited Findings

**Fitbod**
- Generates whole workouts from goals, fitness level and equipment; listing: "AI workouts maximize fitness gains by varying and balancing exercises", "Adaptive AI learns from your edits to its workout recommendations", non-linear periodization, workout "modifiers" — [App Store](https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543)
- Algorithm uses completed sets/reps/weight plus a per-muscle recovery model shown on the workout tab; workouts are not part of a longer periodized cycle — [Garage Gym Reviews, updated 2026-09-25](https://www.garagegymreviews.com/fitbod-review)
- Progression is automatic, driven by recent sessions plus a "how many more reps could you do" question after each set; no user-defined rules — [Liftosaur comparison (competitor), 2026-12-03](https://www.liftosaur.com/compare/progressive-overload-apps)
- Fitbod's founder said users now "want to know why"; TechRadar reported an upcoming "Coach Chat" (interpreter/analyst) and "Workout Insights" to explain why exercises and weights are recommended (mid-2026; article body could not be fetched, only headline + search snippet) — [TechRadar](https://www.techradar.com/health-fitness/fitness-apps/its-no-longer-enough-for-an-app-to-tell-you-what-to-do-people-want-to-know-why-fitness-app-fitbods-founder-on-the-reason-behind-the-ai-fitness-boom)
- Conflicting on launch: one review says Fitbod "recently added a text-based coaching assistant powered by large language models" (e.g. "why did you program front squats today?") — [Agent-Finder](https://agent-finder.co/reviews/fitbod); several 2026 reviews say there is no conversational coach — [SensAI Fitbod review (competitor)](https://www.sensai.fit/blog/fitbod-review-2026). UNVERIFIED whether Coach Chat is live; recent App Store release notes (8.40–8.42, Nov–Dec 2026) say only "Bug fixes and improvements" — [App Store](https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543)
- AI form-check video coaching "in beta" is claimed by a low-reliability source only — UNVERIFIED — [search summary of aigearbase/itechguides-type pages](https://aigearbase.com/tool/fitbod)

**Hevy (incl. Hevy Trainer, Hevy Coach)**
- Hevy Trainer (Pro; launched Feb 2026 per a third-party review — [iconpolls](https://iconpolls.com/blogs/hevy-review-2026-app-profile-login-coach-free-cost-pro-user-experience-frequently-asked-questions)) is an "algorithm-based feature": onboarding on experience, goal, equipment, days/week, session length, priority muscle; output is a plan with rep ranges, rest, suggested starting weights and tips; "Automatic weight progression based on performance" and "Gentle reminders to maintain intensity if progress stalls"; no mention of AI/LLM — [Hevy blog](https://www.hevyapp.com/announcing-hevy-trainer/)
- Exact rule: "You must hit the upper end of the rep range with a specific weight on all prescribed sets for Trainer to increase it" (double progression). Optional deload (off by default) after six weeks drops every suggested weight 40%, sets/reps unchanged. Injuries tab swaps high-risk exercises or adds caution warnings. Program Variety: focused 6-week blocks / manual / varied weekly. Replace offers four alternatives and asks whether the swap is permanent or this session only; "Don't Recommend Again" adds to an Exclude list — [Hevy workout plan generator page](https://www.hevyapp.com/features/workout-plan-generator/)
- Dec 2026 release notes: plateau tip that lets you replace an exercise (3.4.0, Dec 5); Trainer uses 12–20 reps for hard-to-progress exercises like lateral raises (3.3.0, Nov 28); "Connect Hevy to Claude" from Settings > Integrations (3.3.0, Nov 28); send workouts to ChatGPT and Claude; option to make a new Trainer exercise order stick (3.5.0) — [App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350)
- Free routines do not progress; "Previous" column is last session's values — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps); [Hevy App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350)
- No official in-app chat coach found; "Hevy AI coach" search results are a third-party product (athletedata.health) reading Hevy via the Pro API — [athletedata.health](https://www.athletedata.health/integrations/hevy). Hevy Coach is a trainer-facing client-management product with no AI marketed — [coachway.io](https://coachway.io/articles/best-ai-coaching-apps/)

**Strong**
- No AI. Smart features are utilities: warm-up calculator, plate calculator, 1RM estimate, PR calculation, auto rest timer; recent releases (Aug–Dec 2026) are sync, Live Activity rest timers, faster Health import — [App Store](https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577)
- No progression: shows previous results and can copy logged sets into the routine; weight stayed the same after a missed set — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)

**Alpha Progression**
- Pro plan generator (inputs: goals, equipment, frequency, duration, experience, muscle priorities; picks split, exercises, sets, rep targets; editable), single-workout generator that can suggest a focus from recent workouts, and per-set weight/rep recommendations from previous performance, today's sets, planned targets and the weights available in your gym ("if the next weight is too big a jump, it suggests more reps first"); optional RIR targets with periodization and deloads; multiple gym profiles; no AI/LLM or chat mentioned — [alphaprogression.com](https://alphaprogression.com/en)
- RIR is optional and inferred if skipped; changes are set-by-set — [SensAI comparison (competitor), 2026-10-03](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026)
- Suggestions appear as a marker on the set (inline); user can only toggle suggestions on/off — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)

**Dr. Muscle**
- Developer claims (updated 2026-04-04): predicts next loads (~2–3% increases), daily undulating periodization, deload when 1RM drops/plateau detected ("cuts your sets by 50% and drops your weights by 10%"), automatic light sessions after 10+ days off, AMRAP "challenge" suggestions, recovery mode on reported fatigue, volume redistribution for a body part untrained 5+ days, rest-pause by default, rest timer adjusted by set style; plus "AI Chat" over goals/history/diet where "a real human reviews the answers within one business day", AI workout analysis and progress reports — [dr-muscle.com](https://dr-muscle.com/what-makes-dr-muscle-different/)
- Described by a third party as an automated progression algorithm where each completed set updates the next prescription; not a chat coach — [SensAI best AI apps (competitor), mod. 2026-10-15](https://www.sensai.fit/blog/best-ai-workout-app)

**RP Hypertrophy**
- "Adjusts to your pump, soreness and workload feedback" week by week; tells you weight and reps each week; Meso Builder plus 45+ premade plans; Dec 2026 release "Prepares the app for upcoming workout features" — [App Store](https://apps.apple.com/us/app/rp-hypertrophy/id1555614554)
- Rules: low pump + little soreness means more sets; very sore/poorly recovered means fewer; load rises a few percent weekly; deload in last week of each block (every 4th–6th week); Android since Dec 2025 — [SensAI comparison (competitor), 2026-10-03](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026)
- RIR decreases weekly; feedback questions include joint pain; "black box" where users only set muscle priority — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)

**Boostcamp**
- No AI program generator or AI coach; free custom program builder; Pro "Auto Progression" with linear, double progression and missed-rep adjustments; Muscle Tracker, Strength Score (page updated 2026-10-15) — [Boostcamp](https://www.boostcamp.app/is-boostcamp-free)
- Auto Progression applies only to fixed-weight sets, not percentage-based; no stage switching or deload — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)

**Gymshark Training**
- No AI; free library of 450+ workouts/plans; Gymshark support says the app "will no longer be updated with any fixes or new features" and is no longer downloadable on Android (date unclear) — [Gymshark support](https://support.gymshark.com/en-US/article/the-gymshark-training-app)

**Liftosaur**
- Rules you write yourself: Liftoscript text DSL for programs and progression; 61 built-in programs; free editor — [Liftosaur docs](https://www.liftosaur.com/doc/liftoscript); [SensAI Liftosaur review (competitor), 2026-10-31](https://www.sensai.fit/blog/liftosaur-review)
- LLM via outside assistants: MCP server (added 2026-03-08) connecting Claude, ChatGPT, Gemini, listed in Claude's connectors directory and ChatGPT's plugin directory; account actions (read history, create/edit programs, log workouts) need Premium; without Premium an LLM can read the Liftoscript reference and write a program to paste into the web editor; "Week Insights" is stats, not an AI coach — [SensAI Liftosaur review (competitor)](https://www.sensai.fit/blog/liftosaur-review)

**StrengthLog**
- No AI. Linear progression free; double/triple progression Premium; reacts only to whether all reps were completed; no deload — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)
- Logs % of 1RM, RPE, RIR; Premium adds advanced stats, full program library — [App Store](https://apps.apple.com/us/app/id1434229662)

**Setgraph**
- "AI Workout Generator" builds plans from goal, experience, schedule, equipment, age, sex; Smart Plates calculator, 1RM estimator; per-set comparison to last session with % change — [setgraph.app/llms.txt](https://setgraph.app/llms.txt). A Jefit roundup says its AI recommends weight and reps for the next workout — UNVERIFIED, not found on Setgraph's own pages — [Jefit](https://www.jefit.com/wp/guide/7-best-ai-powered-progressive-overload-workout-trackers-of-2026-for-automated-strength-and-muscle-gains/)

**Liftin'**
- No AI features found in listings; simple iPhone/Apple Watch tracker with Apple Health — [App Store](https://apps.apple.com/app/id1445041669)

**Gravl**
- Rules-based core ("partly" AI): estimates 1RM from logged sets, prescribes exercises/reps/weights; targets account for fatigue on later exercises, snap to your plates/dumbbells/stack; Easy/Ideal/Hard set rating adjusts the next prescription; since v1.51 (2026-08-18) tap a target weight to see why it was chosen; AI form checker added v1.40 (2026-02-09); AI import of workouts from Instagram, TikTok, photos or PDFs; AI photo scanning of machine weight ranges; no chat — [SensAI Gravl review (competitor), 2026-09-28](https://www.sensai.fit/blog/gravl-app-review-2026)
- Listing: gym-aware planning (equipment, recovering muscles, last session, neglected lifts); v1.54 (Nov 8 2026) added a daily readiness score from sleep, HRV, resting HR — [App Store](https://apps.apple.com/us/app/personal-trainer-gravl/id6450921637)

**Newer AI-first lifting apps (2025–2026)**
- Juggernaut AI: algorithmic periodization from per-set RPE, daily readiness (0–100 since v3.0), end-of-session/week/block check-ins; warm-up ratings can raise the day's target — [SensAI comparison (competitor)](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026)
- SensAI: LLM coach with memory that regenerates weekly programs and explains reasoning, reads sleep/RHR/HRV via HealthKit (publisher's own app); Ray: LLM voice/chat-first coach that remembers injuries; Arvo: "brand new", set-by-set adaptation and substitutions; Planfit: plan from 11M+ logged workouts, premium real-time AI coach — [SensAI best AI apps (competitor), mod. 2026-10-15](https://www.sensai.fit/blog/best-ai-workout-app)
- Arvo is also described as having a chat coach with "100+ chat tools" that edits the plan; one roundup gives it 2.4 stars from 9 reviews — [search summary of arvo.guru / getfitcraft](https://arvo.guru/best-ai-workout-apps)
- Voice/natural-language logging is a crowded niche of small apps: Repvoice (on-device speech), EchoLift (Apple on-device speech, $4.99 one-time), RepTalk (parses "Bench press, 90 kilos, 8 reps" into a set you review before saving, flags uncertain values), GhostFit (each set an editable entry, weekly cap on free voice logs), Copper ($12.99/mo or $39.99/yr) — [Repvoice](https://play.google.com/store/apps/details?id=app.repvoice); [RepTalk](https://apps.apple.com/app/id6759191361); [EchoLift](https://apps.apple.com/app/echolift/id6757499671); [GhostFit](https://play.google.com/store/apps/details?id=com.fytlog.app); [Copper](https://apps.apple.com/app/id6745196643)

### Inferences
- The incumbents converged on the same subtle, inline pattern: a target weight/reps on the set row, a plan generated once from a short onboarding, and swap/exclude controls. That is what the user's app already has. The differentiators in 2026 are explanation ("why this weight": Gravl v1.51, Fitbod Workout Insights), constraint awareness (Alpha Progression and Gravl snap to available plates/stack; Alpha suggests more reps when the next jump is too big), and LLMs used for input chores (import from screenshot/PDF/social post, photo of a machine's stack, voice logging) rather than for chat.
- Hevy, the closest analogue to the user's app, chose not to build an in-app chatbot: it ships a rules engine (Trainer) and routes LLM use out through Claude/ChatGPT connectors. Liftosaur did the same via MCP. This is a cheap way to offer "AI" without inference costs or hallucination liability.
- Gravl's split (rules for numbers, ML/LLM for perception and import) seems to be the template for "subtle AI that saves effort".

### Gaps
- JuxtaFit: no App Store, Play, web or press result under that spelling (searches returned only an unrelated Circaid Juxta-Fit compression wrap — [Spectrum Healthcare](https://spectrumhc.com/products-treatments/wraps-bandaging/circaid-wrap-juxta-fit/)). May be misspelled, very new, or regional.
- Whether Fitbod Coach Chat / Workout Insights is live as of Dec 2026: sources conflict and no official release note was found.
- Hevy help-center article on Trainer returned 403; details came from Hevy's own feature page and blog instead.
- Whether Fitbod, Juggernaut AI, Dr. Muscle (beyond chat) use ML models vs hand-written rules is not documented publicly.

## Q2. Pricing: free vs paid, monthly/annual prices, AI usage limits

### Takeaway
Smart progression is almost always the paywall line: logging is free, generated plans and auto-progression are Pro. Prices split into two bands: cheap loggers with a rules layer ($24–60/yr: Hevy, Strong, Liftosaur, Boostcamp) and "coach" apps ($60–400/yr: Fitbod, Gravl, Alpha Progression, StrengthLog, RP, Juggernaut, Dr. Muscle). Explicit per-request AI usage caps appear mainly in voice-logging apps (weekly free caps) and in Liftosaur gating MCP account access behind Premium.

### Cited Findings
- Fitbod: no free version (3 free workouts / 7-day trial, inconsistently described); $15.99/mo or $95.99/yr after a 2026 price hike, legacy $12.99/$79.99 — [Garage Gym Reviews, 2026-09-25](https://www.garagegymreviews.com/fitbod-review); [App Store](https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543)
- Hevy: free with no ads; Pro $2.99/mo (a $3.99 listing also appears), $23.99/yr, $74.99 lifetime; Trainer is Pro-only, "no change in price" — [App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350); [Hevy feature page](https://www.hevyapp.com/features/workout-plan-generator/)
- Strong: PRO $4.99/mo or $29.99/yr, lifetime $99.99 (also $79.99 listing) — [App Store](https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577)
- Alpha Progression: free logging forever; Pro (generator, recommendations, deloads, gym profiles) $12.99/mo or $79.99/yr, 14-day trial on annual only; recommendations stop when Pro expires — [alphaprogression.com](https://alphaprogression.com/en). Contradicted: $14.99/mo or $89.99/yr — [Liftosaur comparison, 2026-12-03](https://www.liftosaur.com/compare/progressive-overload-apps)
- Dr. Muscle: ~$49.99/mo or $399.99/yr, meal-plan add-on $18.99/mo — [App Store](https://apps.apple.com/us/app/id1073943857)
- RP Hypertrophy: $34.99/mo or $299.99/yr; Black Friday 2026 $24.99/mo, $199.99/yr; no free tier, no trial — [App Store](https://apps.apple.com/us/app/rp-hypertrophy/id1555614554); [Liftosaur comparison](https://www.liftosaur.com/compare/progressive-overload-apps)
- Boostcamp: free library, tracker and program builder; Pro (Auto Progression, analytics) $14.99/mo or $59.99/yr, 7-day trial on annual — [Boostcamp, 2026-10-15](https://www.boostcamp.app/is-boostcamp-free)
- Gymshark Training: entirely free, no longer updated — [Gymshark support](https://support.gymshark.com/en-US/article/the-gymshark-training-app)
- Liftosaur: free programs/editor/Liftoscript/logging; Premium $4.99/mo, $39.99/yr, $99.99 lifetime (graphs, Week Insights, Watch, REST API + MCP account access) — [SensAI Liftosaur review (competitor), 2026-10-31](https://www.sensai.fit/blog/liftosaur-review)
- StrengthLog: generous free tier; Premium $16.99/mo, $37.99/3 mo, $109/yr (Liftosaur, Dec 2026); other App Store snapshots $11.49/mo, $77.99/yr — [Liftosaur comparison](https://www.liftosaur.com/compare/progressive-overload-apps); [App Store](https://apps.apple.com/us/app/id1434229662)
- Setgraph: free with Pro for unlimited workouts; EU lifetime €58.99; third-party tracker lists $9.29/mo and $184.99 lifetime (conflicting, unverified) — [App Store](https://apps.apple.com/us/app/setgraph-gym-workout-tracker/id1209781676); [AppTail](https://apptail.io/app/setgraph-workout-log-eMK/australia)
- Liftin': free for 5 workouts/month; $2.99/mo, $24.99/yr, $99.99 lifetime — [App Store](https://apps.apple.com/app/id1445041669)
- Gravl: 3 free workouts; $14.99/mo, $34.99/3 mo, $59.99–$89.99/yr — [App Store](https://apps.apple.com/us/app/personal-trainer-gravl/id6450921637); contradicted: $10.99/mo or $69.99/yr and "free version also adjusts weights" — [Liftosaur comparison](https://www.liftosaur.com/compare/progressive-overload-apps)
- Juggernaut AI: $34.99/mo or $349.99/yr, 2-week trial via website — [SensAI comparison (competitor), 2026-10-03](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026)
- LLM coaches: SensAI $6.99/mo or $69.99/yr; Ray $19.99/mo or $119.99/yr; Arvo $3.99/mo or $29.99/yr — [SensAI best AI apps (competitor)](https://www.sensai.fit/blog/best-ai-workout-app)
- Usage caps: GhostFit has weekly caps on free voice logging; common 2026 pattern is free tier with a monthly cap on voice logs and subscription for unlimited — [GhostFit Play listing](https://play.google.com/store/apps/details?id=com.fytlog.app)
- Boostcamp's own FAQ cites Hevy Pro $23.99/yr and Strong PRO $29.99/yr as the cheap comparators — [Boostcamp](https://www.boostcamp.app/is-boostcamp-free)

### Inferences
- Hevy proves the "smart progression inside a cheap Pro" model ($23.99/yr) works at scale; the coach-priced apps charge 3–15x for essentially rules plus better feedback inputs.
- Few apps publish per-request limits for LLM features; the established apps avoid the problem by not running LLMs per user (Hevy/Liftosaur push inference to the user's own Claude/ChatGPT).

### Gaps
- Exact usage limits on Gravl's AI import/form check and Dr. Muscle's AI chat were not found.
- Regional/snapshot price conflicts (Alpha Progression, Gravl, StrengthLog, Setgraph) unresolved; App Store "in-app purchase" lists don't map prices to plans.

## Q3. Reception: what users and reviewers praise and complain about

### Takeaway
The recurring complaint is about whole-workout generators (Fitbod): workouts that feel random, exercise churn, odd volume distribution, and weights that are "wildly off" for specialised goals, with no explanation. Rules-based progression (Hevy Trainer, Boostcamp, StrengthLog) is called sensible but rigid: one rule for all lifts, no deload on misses, can't customise. Praise concentrates on equipment awareness, not having to think about what to do, and weights that adapt to logged performance. Independent Reddit evidence could not be gathered.

### Cited Findings
- Fitbod: "weights and rep schemes seemed wildly off for a weightlifting program"; app "only guess[es] at weights"; reviewer suggested letting users enter maxes; AI workouts "less than stellar"; equipment selection rated 5/5 — [Garage Gym Reviews, 2026-09-25](https://www.garagegymreviews.com/fitbod-review)
- Fitbod: workouts "seem fundamentally random" — [Dr. Muscle review (competitor, self-disclosed)](https://dr-muscle.com/fitbod-app-review-alternative/); forum user: recovery logic yields "heavy squats then a bunch of fluffy cable work", too many sets for small muscles and too few for big lifts, exercises change a lot — [EyeFi forum](https://eyefi.com/t/need-honest-opinions-on-the-fitbod-workout-app/2585); Trustpilot: "many of the workouts generated don't make sense", support/refund complaints — [Trustpilot](https://www.trustpilot.com/review/www.fitbod.me)
- Fitbod: unexplained jump from 120 lb to 135 lb; no custom rules — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)
- Fitbod praise (App Store): weight/rep suggestions carry over and can be adjusted mid-workout with reps auto-updating; AI generation "improved over five months"; complaints: locked out of most of the app during a workout, share prompts — [App Store](https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543)
- Fitbod overall still rated 4.8 from 293K App Store ratings — [App Store](https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543)
- Hevy Trainer: called "genuinely good" and a "proven way to add weight" (GymGod), "sensible" with clear targets (GhostFit); criticised as "a fixed double-progression trigger, not a coach reasoning about why a lift stalled"; poor logging (skipped sets, rounding) degrades it; it doesn't progress a program you already follow, only ones it writes (Hardy) — all competitor-authored — [GhostFit](https://ghostfit.ai/blog/app-comparisons/hevy-trainer-review-2026-is-hevy-s-ai-generator-worth-it); [GymGod](https://gymgod.app/blog/hevy-review); [Hardy](https://hardy.app/articles/hevy-vs-strong)
- Hevy Trainer: one rule for every exercise, can't change it; with imported history it used lighter T2 sets and ignored T1; missed sets don't trigger deload — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)
- No App Store reviews on Hevy's page mentioned Trainer or AI; praise is for videos, analytics, community, lifetime option — [App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350)
- Boostcamp: ignored a written rule when asked; no deload; Auto Progression turned itself on after buying Pro — [Liftosaur comparison (competitor)](https://www.liftosaur.com/compare/progressive-overload-apps)
- RP Hypertrophy: "black box"; "Not enough" volume answer didn't add sets in test — [Liftosaur comparison](https://www.liftosaur.com/compare/progressive-overload-apps); App Store complaints are about price, Monday-start mesos, no cardio, no calendar — not about recommendations; praise: programming makes it "simple, not easy" — [App Store](https://apps.apple.com/us/app/rp-hypertrophy/id1555614554)
- Gravl praise (App Store): adapts each workout "pushing when they're ready and easing off when needed"; "AI picks workouts so they don't have to think about" body parts, can block exercises from being recommended; equipment selection keeps recommendations realistic; flows better than Fitbod (2025-05-03 review); requests: warm-ups, bigger exercise database — [App Store](https://apps.apple.com/us/app/personal-trainer-gravl/id6450921637); [JustUseApp](https://justuseapp.com/en/app/6450921637/personal-trainer-gains-ai/reviews)
- Gravl ratings 4.9 (App Store ~5.5–7K) and 4.8 (Play, 16.8K, 1M+ downloads) — [SensAI Gravl review (competitor)](https://www.sensai.fit/blog/gravl-app-review-2026)
- Gravl critique: Easy/Ideal/Hard is coarser than RIR/RPE; users can't control the adjustment logic; deloads manual — [SensAI](https://www.sensai.fit/blog/gravl-app-review-2026); [Liftosaur](https://www.liftosaur.com/compare/progressive-overload-apps)
- Alpha Progression: only on/off control over suggestions — [Liftosaur](https://www.liftosaur.com/compare/progressive-overload-apps); App Store 4.9 from 2,195 — [SensAI comparison](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026)
- Dr. Muscle: no independent review of recommendation quality found; small App Store rating base (4.4 from ~366) — [App Store](https://apps.apple.com/us/app/id1073943857)
- PUSH (AI progression app): "AI progressive overload can sometimes be quirky" — [TechRadar](https://techradar.com/health-fitness/fitness-apps/push-review-the-ai-app-of-choice-for-strength-based-athletes); TechRadar headline "AI told me to work out less and the results were a disaster" (body not retrievable) — [TechRadar](https://www.techradar.com/health-fitness/ai-told-me-to-work-out-less-and-the-results-were-a-disaster)

### Inferences
- The failure mode users punish is opacity plus overreach: a generator that rewrites the whole session and changes weights without saying why. Rules engines get "rigid" criticism but not "nonsense" criticism.
- Override controls are table stakes and appear in every praised app (Hevy swap-permanent-or-today + "Don't Recommend Again"; Gravl block exercises; Fitbod adjust mid-workout).

### Gaps
- No Reddit (r/fitness, r/weightroom, r/naturalbodybuilding, r/hevy, r/fitbod) threads retrieved; reddit.com was unreachable and search surfaced none. A human pass on those subreddits is needed for unfiltered sentiment.
- No independent hands-on review of hallucinated exercises in any LLM-based strength app was found.
- Most 2026 comparative reviews are written by competing apps; independent sources (Garage Gym Reviews, TechRadar) cover mainly Fitbod.

## Q4. Which features genuinely save effort vs. are seen as gimmicks

### Takeaway
Evidence points to effort-savers being the small inline ones: prefilled next-set targets that adapt to logged performance, snapping to available equipment, one-tap swaps with permanence choice, auto-deload/return-from-break, and import/voice chores. Gimmick-risk sits with full-workout regeneration that churns exercises, coarse black-box volume tweaks, and chat coaches with thin review bases. Explanation of a suggestion is the 2026 trend incumbents are adding.

### Cited Findings
- Not having to decide what to train is the most-cited Gravl benefit; equipment-aware recommendations keep it realistic — [App Store](https://apps.apple.com/us/app/personal-trainer-gravl/id6450921637)
- Equipment selection is Fitbod's best-rated feature (5/5) while its generated weights/workouts are its weakest (3/5) — [Garage Gym Reviews](https://www.garagegymreviews.com/fitbod-review)
- Exercise churn and random pairings are the main Fitbod complaints — [EyeFi forum](https://eyefi.com/t/need-honest-opinions-on-the-fitbod-workout-app/2585); Hevy responded with a "make new Trainer exercise order stick" option and focused 6-week blocks — [Hevy App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350); [Hevy feature page](https://www.hevyapp.com/features/workout-plan-generator/)
- Explanation features: Gravl tap-a-weight "why" (v1.51, Aug 2026) — [SensAI](https://www.sensai.fit/blog/gravl-app-review-2026); Fitbod "Workout Insights" to explain why exercises/weights are recommended (announced 2026) — [TechRadar](https://www.techradar.com/health-fitness/fitness-apps/its-no-longer-enough-for-an-app-to-tell-you-what-to-do-people-want-to-know-why-fitness-app-fitbods-founder-on-the-reason-behind-the-ai-fitness-boom); lack of explanation for a jump criticised — [Liftosaur](https://www.liftosaur.com/compare/progressive-overload-apps)
- Low-friction feedback inputs: Gravl's three-button Easy/Ideal/Hard; Fitbod's "how many more reps" after a set; RP's pump/soreness questions; Alpha's optional RIR inferred if skipped — [SensAI comparison](https://www.sensai.fit/blog/juggernaut-ai-vs-rp-hypertrophy-vs-alpha-progression-2026); [Liftosaur](https://www.liftosaur.com/compare/progressive-overload-apps)
- Automatic handling of breaks and plateaus (Dr. Muscle light sessions after 10+ days, deload on plateau; Hevy plateau tip offering a replacement) — [dr-muscle.com](https://dr-muscle.com/what-makes-dr-muscle-different/); [Hevy App Store](https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350)
- AI as chore removal: Gravl import from Instagram/TikTok/photo/PDF and machine-stack photo scan — [SensAI](https://www.sensai.fit/blog/gravl-app-review-2026); voice logging with review-before-save and uncertainty flags (RepTalk) — [App Store](https://apps.apple.com/app/id6759191361)
- Chat coaches: Dr. Muscle's AI chat needs human review within a business day — [dr-muscle.com](https://dr-muscle.com/what-makes-dr-muscle-different/); Arvo's chat coach has a thin review base (2.4 from 9) — [arvo.guru via search](https://arvo.guru/best-ai-workout-apps)

### Inferences
- For a Hevy-style app with on-device rules already, the highest-value "subtle AI" additions suggested by this evidence: (1) a one-line "why" on each suggested weight; (2) snapping targets to the user's actual plates/stack and offering extra reps when the jump is too big (Alpha Progression's pattern); (3) LLM used for input chores: program import from a photo/screenshot/PDF/text, and possibly voice set entry with confirm-before-save; (4) plateau and return-from-break handling surfaced as a tip with a one-tap action, not a chat.
- Avoid whole-session regeneration that churns exercises; offer stability by default (blocks) with explicit swap controls.
- An in-app chat coach is the most expensive and least proven path; Hevy and Liftosaur instead let users bring their own LLM via connectors/MCP.

### Gaps
- No usage/retention data from any vendor on which smart features users actually engage with.
- No independent evidence on accuracy of camera form-check (Gravl, Fitbod beta) for barbell lifts.
