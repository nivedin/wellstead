# What Wellstead Plus's AI costs, and how to make it cost less

Studied 2026-12-14, after Build My Program shipped to the server. Sources fetched that day: Anthropic's [Pricing](https://platform.claude.com/docs/en/about-claude/pricing.md) and [Optimizing for cost and intelligence](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence.md). Prices change: re-check before acting on a figure here.

## Scope and baseline

- **Calls:** one, `server/src/ai.ts` → Claude Sonnet 5.5 on Anthropic's own API, a single request per build with a JSON schema, no tools, no conversation. The Weekly Review will be the same shape with workout history as its input.
- **Quality bar:** `checkProgram` (`src/lib/ai-protocol.ts`) rejects any program that is broken: an exercise not in the list, the wrong number of days, a day planned twice. Nothing checks whether a program is *good*. So any change that trades quality for cost needs an eval first (below).
- **Baseline, measured on three real builds:**

| Request | Input | Output (of it thinking) | Cost | Time |
|---|---|---|---|---|
| Build Muscle, 4 days, full gym | 5,211 | 2,625 (1,587) | 3.7¢ | 18 s |
| Get Stronger, 3 days, beginner | 4,015 | 2,545 (1,867) | 3.4¢ | 19 s |
| Stay Fit, 2 days, beginner | 3,179 | 1,628 (1,374) | 2.3¢ | 13 s |

Sonnet 5.5 prices: $2 per million input tokens, $10 output, cache write $2.50 (5 min) or $4 (1 h), cache read $0.10, and the Batch API halves everything.

## Where the money goes

Across the three builds:

- **Thinking: 43–61% of the cost.** Sonnet 5.5's default effort is `high`.
- **The visible JSON: 11–28%.**
- **Input: 24–28%.** About 550 tokens of fixed rules, then the numbered exercise list, which depends on the equipment chosen.

At this price the AI isn't a business risk. Plus nets about $5.09 a month after the store's 15%. A Plus member who uses all 20 requests costs about 60–70¢. The two free tries (a build and a review) cost about 6¢ per signed-in user, once.

## Levers, ranked by how much they could save

| Lever | Kind | Could save | Evidence |
|---|---|---|---|
| Claude Haiku 5.5 instead of Sonnet 5.5 | Tradeoff | ~95% (20× cheaper per token) | Price list; Anthropic's guide says "for high-volume work with checkable outputs, try Claude Haiku 5.5 first" |
| Lower effort (`medium` or `low`) | Tradeoff | Up to about half (thinking is 43–61%) | Measured profile. Anthropic measured Sonnet 5.5 at `medium` costing ~59% of `high` on coding, ~7 points lower there |
| Reuse a finished program for an identical request | Free, ours | 100% of the repeats | Inputs are coarse (3 goals × 5 day counts × 3 levels × equipment); with no custom exercises, two people asking the same thing send the same bytes |
| Low effort first, retry at `high` only when `checkProgram` fails | Tradeoff | Most of the lower-effort saving at `high`'s reliability | Anthropic: ~40% cheaper than all-`high` at the same pass rate, where outputs can be checked |
| Prompt caching | Free, needs volume | ~20% at high volume; a 25% surcharge on the cached part at low volume | Requests are single and minutes to days apart. A cache entry lasts 5 minutes (or 1 hour at 2× the write price). It pays only when builds come more often than every few minutes |
| Batch API (50% off) | Free, changes the product | 50% of reviews generated ahead | Results take up to 24 hours. A build is waited on, so it can't batch. Reviews could be written overnight, but the spec says nothing is generated until tapped |
| Shorter JSON (merge reps/seconds, shorter keys) | Free | ~3–5% | ~125–300 output tokens a build; not worth the less readable protocol |
| Shorter exercise list (drop the equipment repeated after names that already say it) | Free | ~1% | ~400 input tokens at $2/M |

### What each would take

1. **Haiku 5.5 and effort** are both quality trades, so neither should go in on a guess. They need the eval below; Anthropic's own figures are for coding and research, not program design.
2. **Reuse identical programs.** Key a store (D1) by a hash of the request when it has no custom exercises, and keep the program for 30 days. Use it for the free build only: a Plus member who builds again expects a new program. Then the free trial, which every signed-in user gets and which will be most of the volume, costs almost nothing. The request holds no personal data (library exercise names only), so storing it is fine.
3. **Caching across users** would mean moving the whole exercise library, in a fixed order, into the system prompt (about 4,000 tokens, the same for everyone), leaving only the chosen equipment and custom exercises in the message. The server would check the equipment rule itself. This changes the protocol, and it pays only above roughly one build every five minutes (about 300 a day). Do it when the logs show that volume, not before.
4. **Batch for reviews:** written ahead on Sunday night from the synced history, a review costs half. But reviews nobody opens are paid for, and it reverses the decision that nothing is generated until tapped. Worth it only if more than half of Plus members open their review. Decide once there's data.

### Skipped, and why

Tool search, context editing, compaction and subagents are all for long agent loops, and these are single requests. Files API and code execution: there's nothing to compute. Image downscaling: no images.

## Measurement

The server now logs each request's input, cache write, cache read, output and thinking tokens (never what was asked or answered): Cloudflare → Workers → `dailygoals-api` → Logs, filter `"ai":`. That shows real cost per request and how far apart requests arrive, which decides levers 3 and 4.

## The eval, and what it settled (2026-12-14)

`server/eval/program-eval.ts`:
- **Inputs:** 20 frozen requests: every goal, 2–6 days, every experience level, equipment from bodyweight only to a full gym.
- **Scoring:** each program is scored by the prompt's own rules: `checkProgram` passes; weekly sets per main muscle (chest, back, quads; hamstrings with glutes) in range for the goal; reps in range; exercises per workout fit the level; no main muscle trained hard on back-to-back days. The volume rule was the only one that told configurations apart; the others were met almost everywhere.
- **Judgement:** the programs were also read side by side.
- **Cost:** $5.03 in all.

**Round 1, the prompt as shipped (two trials each):**

| Configuration | Valid | Every muscle's weekly sets in range | Cost per build | Time |
|---|---|---|---|---|
| Sonnet 5.5 `high` (shipped) | 40/40 | 36/40 | 3.41¢ | 18 s |
| Sonnet 5.5 `medium` | 40/40 | 26/40 | 2.00¢ | 8 s |
| Sonnet 5.5 `low` | 40/40 | 17/40 | 1.57¢ | 5 s |
| Haiku 5.5 (default) | 40/40 | 22/40 | 0.20¢ | 14 s |

The cheaper configurations mostly miscounted sets across the week, over or under. So the prompt now gives ranges instead of "about N" (10–14 to build muscle, 6–10 to get stronger, 4–8 for general fitness). It also says to add each muscle's sets across the whole week and check them before answering, and to come as close as the days allow when the range can't be reached.

**Round 2, the clearer prompt:**

| Configuration | Valid | Every muscle's weekly sets in range | Cost per build | Time |
|---|---|---|---|---|
| Sonnet 5.5 `high` (one trial) | 20/20 | 19/20 | 4.10¢ | 23 s |
| Sonnet 5.5 `medium` | 40/40 | 39/40 | 2.91¢ | 15 s |
| Haiku 5.5 | 39/40 (one ran out of tokens) | 38/39 | 0.32¢ | 23 s |

**Decision: Sonnet 5.5 at `medium` with the clearer prompt, retried at `high` when the answer isn't a usable program.**
- Read side by side, `medium` and `high` write nearly the same programs.
- Against what shipped, `medium` is 15% cheaper, faster, and keeps the rules better (39/40 against 36/40).

**Haiku was not chosen.** It keeps the rules just as well at a tenth of the cost, but its exercise choices are weaker, in ways the rules don't measure:
- pull days that are mostly curls;
- five sets of isolation work for beginners;
- a workout whose only lower-body work is a wall sit.

**What could bring Haiku back.** Rules that catch those faults, a push/pull balance check for example, would let a Haiku-first, Sonnet-when-it-fails design be judged fairly. Re-run this eval before any model or prompt change: `cd server && npx tsx eval/program-eval.ts out.json sonnet-medium haiku` (about $0.80 a configuration at two trials).

**Faults all models share, for a later prompt pass:**
- Nordic curls for beginners;
- three curl variations on one pull day in advanced 6-day plans.

## From a Photo and AI Review of a workout (2026-12-26)

Both are Sonnet 5.5 at `medium`, retried at `high` when the answer can't be used. Neither uses a cache: a system prompt this short isn't cached, and the photo is new each time.

| | In | Out | Cost | Time |
|---|---|---|---|---|
| From a Photo, one workout of six lines | 9,800 tokens (about 2,000 of them the photo, most of the rest the library's names) | 790 | 2.8¢ | 6 s |
| From a Photo, a week of four workouts | 9,800 | 1,300–1,500 | 3.3¢ | 7 s |
| From a Photo, no workout in it (uses no allowance) | 8,200 | 30 | 1.7¢ | 1.5 s |
| AI Review of a workout of 2–5 exercises | 2,400–3,300 | 230–290 | 0.9¢ | 2–3 s |

- **Most a Plus month can cost:** 20 shared requests at about 3¢ and 30 AI Reviews at about 1¢, so about 90¢.
- **A free account:** one try of each, about 4¢ more than before.
- **Checked on:** three drawn boards and a photo of no board (`server/eval/photo-try.ts`), every line read right and placed right, the blurred one with two doubts told; and six made-up workouts (`server/eval/workout-review-try.ts`). Real photos of real gyms are still to try.
- **AI Review never says a number the workout doesn't hold:** `checkWorkoutReview` refuses it and it's asked for again. That also caught advice to keep to the plan, which is now allowed.
