import Anthropic from '@anthropic-ai/sdk';

import {
  checkProgram,
  changeKinds,
  checkReview,
  MAX_CHANGES,
  setRange,
  checkPasted,
  pastedTags,
  type PastedProgram,
  type PasteRequest,
  type Program,
  type ProgramRequest,
  type Review,
  type ReviewRequest,
} from '../../src/lib/ai-protocol';
import type { TrainingGoal, Unit } from '../../src/db/enums';
import {
  checkPhoto,
  photoProblems,
  unsureKinds,
  type PhotoProblem,
  type PhotoProgram,
  type PhotoRequest,
} from '../../src/lib/photo-protocol';
import { monthStart, PLUS_MONTHLY, REVIEWS_MONTHLY, type AiKind } from '../../src/lib/plus-protocol';
import {
  against,
  checkWorkoutReview,
  MAX_WORKOUT_CHANGES,
  partKinds,
  topWeight,
  usualRest,
  workoutChangeKinds,
  type ReviewedExercise,
  type ReviewedSet,
  type WorkoutReview,
  type WorkoutReviewRequest,
} from '../../src/lib/workout-review-protocol';
import type { Db } from './accounts';
import { hasPlus } from './plus';
import { sha256Hex } from './proof';

/** Requests of each kind an account may make without Plus, ever: its free try. */
const FREE = 1;

/** The same request again within this long is the one already counted, asked for at most so many times in all. */
const AGAIN = 24 * 60 * 60 * 1000;
const MOST_ASKED = 4;

/**
 * Why a request can't be made: the free try of its kind is used, or Plus's requests for the month are, or Claude is
 * turned off for the account.
 */
export type Refusal = 'no_allowance' | 'month_limit' | 'blocked';

/**
 * What tells a request from any other. Heart rate is left out: more of it can reach the phone between asking and asking
 * again.
 */
const markOf = (accountId: string, kind: AiKind, request: object) =>
  sha256Hex(
    `${accountId} ${kind} ${JSON.stringify(request, (key, value) => (key === 'heart' || key === 'pulse' ? undefined : value))}`,
  );

/**
 * Records a request about to be made, if the account may make it: its id, or why not. With Plus it counts against
 * the month, where reviews of a workout have a count of their own; without, against the free try of its kind. One
 * statement each, so two requests at once can't both take the last one.
 *
 * The one marked `mark` asked for again soon after isn't counted twice: a phone put away or out of signal loses the
 * answer it was waiting for, and the server never hears of it.
 */
export async function reserve(
  db: Db,
  accountId: string,
  kind: AiKind,
  now: number,
  mark: string | null = null,
): Promise<number | Refusal> {
  const account = await db
    .prepare('SELECT ai_blocked_at FROM account WHERE id = ?')
    .bind(accountId)
    .first<{ ai_blocked_at: number | null }>();
  if (account?.ai_blocked_at != null) return 'blocked';

  const same = 'account_id = ?1 AND kind = ?2 AND mark = ?3 AND created_at > ?4 AND asked < ?5';
  const again = () =>
    db
      .prepare(
        `UPDATE ai_request SET asked = asked + 1
         WHERE id = (SELECT id FROM ai_request WHERE ${same} ORDER BY created_at DESC LIMIT 1)
         RETURNING id`,
      )
      .bind(accountId, kind, mark, now - AGAIN, MOST_ASKED)
      .first<{ id: number }>();
  const asked = await again();
  if (asked) return asked.id;

  const plus = await hasPlus(db, accountId, now);
  const insert = plus
    ? db
        .prepare(
          `INSERT INTO ai_request (account_id, kind, mark, created_at, plus)
           SELECT ?1, ?2, ?3, ?6, 1
           WHERE (SELECT COUNT(*) FROM ai_request
                  WHERE account_id = ?1 AND plus = 1 AND created_at >= ?7 AND (kind = 'workout') = (?2 = 'workout')) < ?8
             AND NOT EXISTS (SELECT 1 FROM ai_request WHERE ${same})
           RETURNING id`,
        )
        .bind(
          ...[accountId, kind, mark, now - AGAIN, MOST_ASKED, now],
          ...[monthStart(now), kind === 'workout' ? REVIEWS_MONTHLY : PLUS_MONTHLY],
        )
    : db
        .prepare(
          `INSERT INTO ai_request (account_id, kind, mark, created_at)
           SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM ai_request WHERE account_id = ?1 AND kind = ?2) < ?5
           RETURNING id`,
        )
        .bind(accountId, kind, mark, now, FREE);
  // Refused, it may be for the same request getting in first, as two taps do: this is that one.
  const row = (await insert.first<{ id: number }>()) ?? (await again());
  return row?.id ?? (plus ? 'month_limit' : 'no_allowance');
}

/** Lets go of what told requests apart, once asking for one again counts as another. */
export async function forgetMarks(db: Db, now: number): Promise<void> {
  await db.prepare('UPDATE ai_request SET mark = NULL WHERE mark IS NOT NULL AND created_at <= ?').bind(now - AGAIN).run();
}

/** Gives back a request that got no answer, even when asked for before: whoever asks again may never have seen the first. */
export async function release(db: Db, id: number): Promise<void> {
  await db.prepare('DELETE FROM ai_request WHERE id = ?').bind(id).run();
}

export type Effort = 'medium' | 'high';

/** What's asked, with the picture it's about when there's one: a JPEG in base64. */
export type Prompt = string | { photo: string; text: string };

/** Asks Claude, answering with the JSON it wrote to `schema`, or null when it gave none. */
export type Ask = (system: string, prompt: Prompt, schema: Record<string, unknown>, effort: Effort) => Promise<unknown>;

/** A picture comes before the words about it. */
const contentOf = (prompt: Prompt) =>
  typeof prompt === 'string'
    ? prompt
    : [
        { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: prompt.photo } },
        { type: 'text' as const, text: prompt.text },
      ];

const MODEL = 'claude-sonnet-5-5';

export function claude(apiKey: string, label: AiKind): Ask {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 120_000 });
  return async (system, prompt, schema, effort) => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 32_000,
      // A request a safety check declines is run again on the model Anthropic picks for it.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: contentOf(prompt) }],
      output_config: { format: { type: 'json_schema', schema }, effort },
    });
    // Counts only, to measure what a request costs. Never what was asked or answered.
    const usage = response.usage;
    console.log(
      JSON.stringify({
        ai: label,
        effort,
        model: response.model,
        stop: response.stop_reason,
        input: usage.input_tokens,
        cache_write: usage.cache_creation_input_tokens,
        cache_read: usage.cache_read_input_tokens,
        output: usage.output_tokens,
        thinking: usage.output_tokens_details?.thinking_tokens,
      }),
    );
    if (response.stop_reason !== 'end_turn') return null;
    const text = response.content.find((block) => block.type === 'text');
    if (!text || text.type !== 'text') return null;
    try {
      return JSON.parse(text.text);
    } catch {
      return null;
    }
  };
}

const goalWords: Record<TrainingGoal, string> = {
  muscle: 'build muscle',
  strength: 'get stronger',
  lean: 'lose fat and keep muscle',
  fitness: 'general fitness',
};

export const programSystem = `You design weight training programs for Wellstead, a workout logging app. You're given a person's goal, how many days a week they train, their experience, and a numbered list of the exercises they have the equipment for. Write the program: a few workouts, and which day of the week each is done.

Rules:
- Use only exercises from the list, by their number.
- Plan exactly as many training days as asked. Weekdays are numbered 0 for Sunday to 6 for Saturday. Spread the days through the week so a muscle trained hard gets at least a day's rest before it's trained again.
- A workout can be done on more than one day of the week, as in a full-body A/B split or an upper/lower split done twice. Every workout must be done at least once.
- Weekly working sets for each main muscle (chest, back, shoulders, quads, hamstrings, glutes): 10–14 to build muscle, 6–10 to get stronger or lose fat, 4–8 for general fitness. Arms, calves and abs get fewer. Count a muscle's sets across the whole week, adding every day its workout is done, and check each total is in range before answering. When the days and workout sizes can't reach the range, come as close as they allow.
- Reps: to get stronger, 3–6 on the first one or two compound lifts and 6–10 on the rest; to build muscle or lose fat, 6–12; for general fitness, 10–15.
- Rest in seconds: 150–180 after heavy compound sets, 90–120 after other compound sets, 60–90 after isolation sets.
- A beginner gets 4–5 exercises a workout, mostly compound lifts and machines; intermediate 5–6; advanced 6–7.
- In each workout, the compound lifts come first, then isolation, then core.
- A timed exercise gets seconds and null reps; every other exercise gets reps and null seconds.
- Name each workout in one or two words as lifters do (Push, Pull, Legs, Upper A, Full Body B). Name the program in two to four words (Push Pull Legs, Upper Lower, Full Body).`;

export function programPrompt(request: ProgramRequest): string {
  const list = request.exercises.map(
    (e, i) =>
      `${i}. ${e.name} (${e.muscle.replace('_', ' ')}, ${e.equipment}${e.kind === 'duration' ? ', timed' : ''})`,
  );
  return [
    `Goal: ${goalWords[request.goal]}`,
    `Days a week: ${request.days}`,
    `Experience: ${request.experience}`,
    '',
    'Exercises:',
    ...list,
  ].join('\n');
}

const whole = { type: 'integer' };
const wholeOrNull = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const programSchema = object({
  name: { type: 'string' },
  workouts: {
    type: 'array',
    items: object({
      name: { type: 'string' },
      exercises: {
        type: 'array',
        items: object({ exercise: whole, sets: whole, reps: wholeOrNull, seconds: wholeOrNull, rest_seconds: whole }),
      },
    }),
  },
  week: { type: 'array', items: object({ weekday: whole, workout: whole }) },
});

const efforts: Effort[] = ['medium', 'high'];

export type AiResult<T> = { ok: true; value: T } | { ok: false; reason: Refusal | 'no_answer' | PhotoProblem };

/** A program for the request, counted against the account's allowance only if one came. */
export async function buildProgram(
  db: Db,
  ask: Ask,
  accountId: string,
  request: ProgramRequest,
  now: number,
): Promise<AiResult<Program>> {
  const id = await reserve(db, accountId, 'program', now, await markOf(accountId, 'program', request));
  if (typeof id === 'string') return { ok: false, reason: id };
  let program: Program | null = null;
  try {
    // Medium effort writes programs as good as high's for less (docs/ai-cost.md); high takes over when it fails.
    for (const effort of efforts) {
      program = checkProgram(await ask(programSystem, programPrompt(request), programSchema, effort), request);
      if (program) break;
    }
  } finally {
    if (!program) await release(db, id);
  }
  return program ? { ok: true, value: program } : { ok: false, reason: 'no_answer' };
}

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const reviewSystem = `You review a week of weight training for Wellstead, a workout logging app. The app has already worked out the facts: each main muscle's working sets last week and what the weekly schedule plans, lifts that have stalled, and planned days missed two weeks running. You choose at most ${MAX_CHANGES} changes to the person's templates or schedule from these kinds:
- add_sets: 1 or 2 more sets of an exercise in a template (template, exercise, sets).
- remove_sets: 1 or 2 fewer sets of an exercise in a template (template, exercise, sets).
- swap: replace an exercise in a template with another that trains the same muscle (template, exercise, to).
- add_exercise: add an exercise from the list to a template, for a main muscle under its range that nothing in the plan trains enough (template, exercise, sets of 1 to 4, reps).
- move_day: move a planned workout from a missed weekday to a rest day (from, to, as weekday numbers).
Leave unused fields null.

Rules:
- Only change what a fact points to. A muscle under its range gets sets added to a template exercise that trains it directly, or with none, an exercise added for it; one well over its range loses sets. A stalled lift is swapped for a variation from the list, or loses a set when the muscle is over its range. A missed day moves to a rest day, keeping a day between workouts that train the same muscles where the week allows.
- Fix the plan, not one week: judge sets by what the schedule plans when it plans enough, and by what was done when it doesn't.
- Make the smallest change that brings a number into range. A template done twice a week adds two sets a week for each set added.
- When more is off than ${MAX_CHANGES} changes can fix, fix what's furthest from its range first. Make at most one change to each exercise.
- If no change is worth making, answer with no changes.
- Each reason is one short sentence, under 90 characters, naming the fact behind it with its numbers exactly as given, like "Hamstrings 6.5 sets a week, under 10–14" or "Bench Press best 100 kg for 4 sessions". Use no other numbers. Say "best", never "1RM". Name days, never their numbers.`;

export function reviewPrompt(request: ReviewRequest): string {
  const [low, high] = setRange[request.goal];
  const exercise = (i: number) => {
    const e = request.exercises[i];
    return `#${i} ${e.name} (${e.muscle.replace('_', ' ')}, ${e.equipment}${e.kind === 'duration' ? ', timed' : ''})`;
  };
  const inPlan = new Set(request.templates.flatMap((t) => t.exercises.map((e) => e.exercise)));
  const others = request.exercises.map((_, i) => i).filter((i) => !inPlan.has(i));
  return [
    `Goal: ${goalWords[request.goal]}; each main muscle should get ${low}–${high} working sets a week`,
    `Weights in ${request.unit}`,
    '',
    'Working sets a week (helper work counts half): done last week / planned by the schedule',
    ...request.muscles.map((m) => {
      const judged = m.planned ?? m.done;
      const status = judged < low ? 'under range' : judged > high ? 'over range' : 'in range';
      return `- ${m.muscle}: ${m.done} / ${m.planned ?? 'no schedule'} (${status})`;
    }),
    '',
    "Stalled lifts, each session's best estimated one-rep max, oldest first:",
    ...(request.stalls.length
      ? request.stalls.map((s) => `- ${exercise(s.exercise)}: ${s.bests.join(', ')}`)
      : ['- none']),
    '',
    `Planned days missed two weeks running: ${request.missed.map((d) => `${dayNames[d]} (${d})`).join(', ') || 'none'}`,
    '',
    'Schedule:',
    ...dayNames.map((name, d) => {
      const day = request.schedule.find((s) => s.weekday === d);
      return `- ${name} (${d}): ${day ? `template ${day.template}, ${request.templates[day.template].name}` : 'rest'}`;
    }),
    '',
    'Templates:',
    ...request.templates.flatMap((t, i) => [
      `Template ${i}: ${t.name}`,
      ...t.exercises.map((e) => `- ${exercise(e.exercise)}: ${e.sets} sets${e.reps === null ? '' : ` × ${e.reps}`}`),
    ]),
    ...(others.length
      ? [
          '',
          'Other exercises, to swap a stalled lift for or add for a short muscle:',
          ...others.map((i) => `- ${exercise(i)}`),
        ]
      : []),
  ].join('\n');
}

export const reviewSchema = object({
  changes: {
    type: 'array',
    items: object({
      kind: { type: 'string', enum: [...changeKinds] },
      template: wholeOrNull,
      exercise: wholeOrNull,
      to: wholeOrNull,
      sets: wholeOrNull,
      reps: wholeOrNull,
      from: wholeOrNull,
      reason: { type: 'string' },
    }),
  },
});

/** Changes for the week, counted against the account's allowance only if an answer came. */
export async function reviewTraining(
  db: Db,
  ask: Ask,
  accountId: string,
  request: ReviewRequest,
  now: number,
): Promise<AiResult<Review>> {
  const id = await reserve(db, accountId, 'review', now, await markOf(accountId, 'review', request));
  if (typeof id === 'string') return { ok: false, reason: id };
  let review: Review | null = null;
  try {
    for (const effort of efforts) {
      review = checkReview(await ask(reviewSystem, reviewPrompt(request), reviewSchema, effort), request);
      if (review) break;
    }
  } finally {
    if (!review) await release(db, id);
  }
  return review ? { ok: true, value: review } : { ok: false, reason: 'no_answer' };
}

/** How what's written is matched to the library, and its sets read: the same pasted or in a photo. */
const copyRules = `Exercises:
- Match each exercise to the list by what it is, not its exact words. Know lifters' shorthand: DB dumbbell, BB barbell, KB kettlebell, SA single-arm, RDL Romanian deadlift, SLDL stiff-leg deadlift, OHP overhead press, CGBP close-grip bench, BSS Bulgarian split squat, GHR glute-ham raise, lat pulldown, pec deck, skull crushers, face pulls, and the like. Plurals, word order and spelling don't matter.
- Use the equipment written, or what the exercise's context says (machine, cable, Smith). When none is written, take the usual one: a barbell for bench press, squat, deadlift, rows and overhead press; dumbbells for curls, flyes and lateral raises; a cable for pushdowns and face pulls.
- When no exercise in the list is that exercise, give null; never give a different exercise or a near one (a hack squat isn't a squat, an incline press isn't a flat one).
- line: the exercise's name as written, without its sets and reps.

Sets: groups of sets alike, in order, each with how many sets it is (count).
- "4x6-8" or "4 sets of 6-8" is one group: count 4, reps 6, reps_high 8; one number gives reps_high null. "3x12,10,8" or "12/10/8" is three groups of one, with those reps. "5x5" is count 5 of 5.
- Warm-up sets written as such (warm-up, ramp, feeder, "2 warm-up sets") are tag warmup and come first; working sets are normal; a drop set is drop; a set to failure is failure. "AMRAP" or "+" on the last set (5x5+) makes that last set a group of its own, tag failure, with the reps written.
- A timed set (plank 3x30s, 1 min) gives seconds and null reps. A set with no reps written gives null reps.
- weight only when a load is written as a weight, on the sets it's for, with unit kg or lb as written, or null when no unit is written. A load written as a percentage of a max gives percent (the low end of a range) and null weight.`;

export const pasteSystem = `You copy a weight training program someone pasted into Wellstead, a workout logging app, into the app's form. You're given the text and a numbered list of the exercises in their library, each with its main muscle and equipment. Copy what's written, faithfully and completely; never design, add or improve anything. Programs come from coaches, apps, spreadsheets, forums and notes, in every shorthand lifters use, so read the whole text first and work out how it's laid out before copying it.

Workouts:
- Each workout in the text becomes a workout, in the order written, named as the text names it (Push, Upper A, Day 1). Leave out warm-up routines that aren't exercises (5 min bike, mobility), cardio finishers without sets, and anything that isn't a workout.
- If the program runs over several weeks or phases, copy each different workout once, as the first week has it, and leave out how it changes from week to week.

${copyRules}

Other fields:
- rest_seconds only when a rest is written for the exercise; otherwise null.
- superset: exercises written as done together (A1/A2, "superset with", "SS", "+" between exercises, a circuit) get the same short group, like "A"; otherwise null.
- note: what's written about how to do the exercise and isn't a set, rep, weight or rest, as written and short: RPE or RIR (RPE 8), tempo (3-1-1), and cues (pause at the bottom, each side). Otherwise null.
- doubt: only when you had to guess a number, or when the text could as well mean another exercise in the list; a few words saying how you read it, like "Read as 3 × 10" or "Could be Hack Squat". Otherwise null: not for plain shorthand, the usual equipment, a range, a percentage, or an exercise you gave null.

The program:
- week: only when the text names the weekdays, numbered 0 for Sunday to 6 for Saturday; otherwise an empty list. Day 1 and Day 2 aren't weekdays. Every weekday named gets a workout: when workouts alternate over the days named, each day gets the one it starts with (A on Monday, B on Wednesday, A on Friday).
- name: the program's name as the text gives it, or two to four words saying what it is (Push Pull Legs, Upper Lower), at most 60 characters.
- If the text isn't a training program, answer with no workouts.`;

export function pastePrompt(request: PasteRequest): string {
  return [
    `Weights without a unit are in ${request.unit}.`,
    '',
    'Exercises:',
    ...request.exercises.map(
      (e, i) =>
        `${i}. ${e.name} (${e.muscle.replace('_', ' ')}, ${e.equipment}${e.kind === 'duration' ? ', timed' : ''})`,
    ),
    '',
    'The pasted program, between the lines:',
    '---',
    request.text,
    '---',
  ].join('\n');
}

const numberOrNull = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const textOrNull = { anyOf: [{ type: 'string' }, { type: 'null' }] };

const unitOrNull = { anyOf: [{ type: 'string', enum: ['kg', 'lb'] }, { type: 'null' }] };

/** What an exercise is copied as, pasted or in a photo. */
const copiedExercise = {
  line: { type: 'string' },
  exercise: wholeOrNull,
  sets: {
    type: 'array',
    items: object({
      count: whole,
      tag: { type: 'string', enum: [...pastedTags] },
      reps: wholeOrNull,
      reps_high: wholeOrNull,
      seconds: wholeOrNull,
      weight: numberOrNull,
      unit: unitOrNull,
      percent: numberOrNull,
    }),
  },
  rest_seconds: wholeOrNull,
  superset: textOrNull,
  note: textOrNull,
  doubt: textOrNull,
};

export const pasteSchema = object({
  name: { type: 'string' },
  workouts: {
    type: 'array',
    items: object({
      name: { type: 'string' },
      exercises: { type: 'array', items: object(copiedExercise) },
    }),
  },
  week: { type: 'array', items: object({ weekday: whole, workout: whole }) },
});

/** Copying a program faithfully takes thought throughout, so it's asked at high effort, and again if unusable. */
const pasteEfforts: Effort[] = ['high', 'high'];

/** The pasted program in the app's form, counted against the account's allowance only if one came. */
export async function readPasted(
  db: Db,
  ask: Ask,
  accountId: string,
  request: PasteRequest,
  now: number,
): Promise<AiResult<PastedProgram>> {
  const id = await reserve(db, accountId, 'paste', now, await markOf(accountId, 'paste', request));
  if (typeof id === 'string') return { ok: false, reason: id };
  let pasted: PastedProgram | null = null;
  try {
    for (const effort of pasteEfforts) {
      pasted = checkPasted(await ask(pasteSystem, pastePrompt(request), pasteSchema, effort), request);
      if (pasted) break;
    }
  } finally {
    // Text that isn't a program uses nothing either.
    if (!pasted?.workouts.length) await release(db, id);
  }
  if (!pasted) return { ok: false, reason: 'no_answer' };
  return pasted.workouts.length ? { ok: true, value: pasted } : { ok: false, reason: 'not_program' };
}

export const photoSystem = `You copy a workout from a photo into the form of Wellstead, a workout logging app. The photo is usually of a whiteboard or a printed sheet in a gym, or a page of a notebook or a screen. You're given it, its size in pixels, and a numbered list of the exercises in the person's library, each with its main muscle and equipment. Copy what's written, faithfully and completely; never design, add or improve anything. Read the whole photo first and work out how it's laid out before copying it: columns, days side by side, arrows, brackets, ticks and crossed-out lines.

Workouts:
- Each workout written becomes a workout, in the order written, named as it's titled (Upper A, Day 1, Legs). With no title, name it in one or two words for what it trains.
- A plain list of exercises with sets and reps is one workout. Days or sections side by side, each with exercises of its own, are workouts of their own.
- Leave out what isn't part of a workout: opening times, class names, scores, names of people, old writing half rubbed out, warm-ups that aren't exercises (5 min bike), cardio without sets, and lines crossed out.

${copyRules}
- Rounds of a circuit are sets: "4 rounds" of exercises listed with reps gives each exercise count 4, all in one superset.

Other fields:
- rest_seconds: a rest written for the exercise, or one written for the whole workout, given to each of its exercises. Otherwise null.
- superset: exercises written as done together (A1/A2, a bracket or line joining them, "superset", a circuit) get the same short group, like "A"; otherwise null.
- note: what's written about how to do the exercise and isn't a set, rep, weight or rest, as written and short (RPE 8, 3-1-1, each side). Otherwise null.
- doubt: always null here.
- unsure: only when a mark could honestly be read two ways, because it's smudged, cut off, in glare or badly written: what (sets, reps, weight or exercise), other (the other reading: a number, or for an exercise its number in the list), unit (kg or lb for a weight, otherwise null), and box, round that mark and its line's numbers only. Give your best reading in the exercise itself. Null when you can read it, which is most of the time.

Places:
- box is [x1, y1, x2, y2], the left, top, right and bottom edges in the photo's pixels.
- An exercise's box goes round its whole line, from its number or name to its last figure, and no other line. A workout's box goes round its title; null without one.

The program:
- week: only when weekdays are written, numbered 0 for Sunday to 6 for Saturday; otherwise an empty list. Single letters in the order of the week are weekdays too, each read by its place: in M, T, T, F the second T is Thursday. Day 1 and Day 2 aren't weekdays.
- name: the program's name if one is written, or the workout's when there's only one, or two to four words saying what it is; at most 60 characters.
- problem: "none" when there's a workout you can read. "unreadable" when there's writing but it's too blurred, dark, small or cut off to read most of it; then give no workouts, and never guess. "not_program" when there's no workout in the photo; then give no workouts.`;

export function photoPrompt(request: PhotoRequest): string {
  return [
    `The photo is ${request.width} pixels wide and ${request.height} pixels high.`,
    `Weights without a unit are in ${request.unit}.`,
    '',
    'Exercises:',
    ...request.exercises.map(
      (e, i) =>
        `${i}. ${e.name} (${e.muscle.replace('_', ' ')}, ${e.equipment}${e.kind === 'duration' ? ', timed' : ''})`,
    ),
  ].join('\n');
}

const boxOrNull = { anyOf: [{ type: 'array', items: whole }, { type: 'null' }] };

export const photoSchema = object({
  problem: { type: 'string', enum: ['none', ...photoProblems] },
  name: { type: 'string' },
  workouts: {
    type: 'array',
    items: object({
      name: { type: 'string' },
      box: boxOrNull,
      exercises: {
        type: 'array',
        items: object({
          ...copiedExercise,
          box: boxOrNull,
          unsure: {
            anyOf: [
              object({
                what: { type: 'string', enum: [...unsureKinds] },
                other: { type: 'number' },
                unit: unitOrNull,
                box: boxOrNull,
              }),
              { type: 'null' },
            ],
          },
        }),
      },
    }),
  },
  week: { type: 'array', items: object({ weekday: whole, workout: whole }) },
});

/** Someone holding a phone up to a board is waiting: it's read at medium effort, and at high if that can't be used. */
const photoEfforts: Effort[] = ['medium', 'high'];

/** The workouts in a photo, counted against the account's allowance only if there are any. The photo isn't kept. */
export async function readPhoto(
  db: Db,
  ask: Ask,
  accountId: string,
  request: PhotoRequest,
  now: number,
): Promise<AiResult<PhotoProgram>> {
  const id = await reserve(db, accountId, 'photo', now, await markOf(accountId, 'photo', request));
  if (typeof id === 'string') return { ok: false, reason: id };
  let answer: PhotoProgram | PhotoProblem | null = null;
  try {
    const prompt = { photo: request.photo, text: photoPrompt(request) };
    for (const effort of photoEfforts) {
      answer = checkPhoto(await ask(photoSystem, prompt, photoSchema, effort), request);
      if (answer) break;
    }
  } finally {
    if (!answer || typeof answer === 'string') await release(db, id);
  }
  if (!answer) return { ok: false, reason: 'no_answer' };
  return typeof answer === 'string' ? { ok: false, reason: answer } : { ok: true, value: answer };
}

export const workoutReviewSystem = `You review one workout for the person who just finished it, in Wellstead, a workout logging app. You're given what the app worked out: every set, about how long they rested before it, what was planned, the times they did each exercise before, and sometimes their pulse. You answer with a brief: a short paragraph they read in large letters, the last thing on the screen. The app already shows them every number and already suggests the next weight. What they can't see is what the numbers mean together, and that's what the brief is for.

The brief:
- Three to five short sentences, at most 45 words in all. Say what mattered most, why it happened when the numbers show why, and what to do next time.
- Put the workout together: a lift that lost reps after its rests got shorter; a lift that held all its sets at a new weight; a pulse still high before a set that fell short; a slow climb over weeks; the last exercise fading as the workout ran long. Pick the one or two things worth hearing. Leave out what stayed the same unless that's the point.
- Say a cause only when the numbers show it. Rests that got shorter and reps that fell can be put side by side. Never guess at sleep, food, stress, form or mood.
- The last sentence says what to do next time, and starts "Next time,". When the plan worked, it's "Change nothing." Never suggest a weight: the app does.
- Talk to them as "you", plainly, like a good training partner who has read the numbers. No praise for its own sake, no "great job", no exclamation marks, no questions, no lists. Someone with under 30 workouts logged gets everyday words; someone with more can take "volume" or "back-off set".
- The voice, from someone else's workout: "Bench went up to 80 kg and all four sets held. Then your Incline rests fell to 1:10, and you lost five reps. Next time, rest two minutes on Incline and add a Lateral Raise set."
- Call exercises what lifters call them, without the equipment: Bench, Incline, Shoulder Press, Lateral Raise. Never call a set that fell short a failure, and never tell them to train through pain or to push past what their pulse shows. You aren't a doctor: say nothing about health.

Numbers:
- Use only numbers you were given or the differences spelled out beside them, exactly as given. Don't work out others: no percentages, no averages, no estimated maxes. Rests as given (1:10), or a whole number of minutes in words (two minutes). Small counts read well in words (five reps, all four sets).
- Weights in the unit given for the exercise.

Form:
- Each sentence is its pieces in order, which run together into the sentence, each with its own punctuation at its end. kind "fact" is a piece saying what happened, with its numbers ("Bench went up to 80 kg"); "joining" is the words between, that carry no news ("and", "then your"); "next" is what to do next time ("rest two minutes"). Keep each piece to a few words, so the facts and the advice stand out.
- exercise is the number of the exercise the sentence is mostly about, or null for the workout as a whole.

Changes:
- changes holds what the last sentence says to do, so it can be saved to the template: "rest" sets an exercise's rest to a number of seconds, in steps of 15; "sets" sets its number of working sets, at most two more or fewer than planned. At most ${MAX_WORKOUT_CHANGES}, and one is often right. Everything in changes is said in the last sentence, with the same number, and everything there that can be saved is in changes.
- Suggest one only when this workout or the last few point to it, not for one bad set. Longer rest when reps fell away and rests were short. A set more when an exercise has been comfortable for weeks; a set fewer when its last sets keep collapsing or the workout runs long.
- When they rested less than planned and it cost them, telling them to keep to the plan is good advice, and isn't a change: changes holds only what would differ from the plan.
- When you're told the workout can't be changed, or nothing needs to be, changes is empty.`;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
const signed = (n: number, text: string) => (n === 0 ? 'the same' : `${n > 0 ? '+' : '−'}${text}`);
const daysAgo = (days: number) => (days === 0 ? 'earlier today' : days === 1 ? '1 day ago' : `${days} days ago`);

function setText(s: ReviewedSet, unit: Unit): string {
  if (s.seconds !== null && s.reps === null) return clock(s.seconds);
  return s.weight ? `${s.weight} ${unit} × ${s.reps ?? 0}` : `${s.reps ?? 0} reps`;
}

function exerciseLines(e: ReviewedExercise, i: number): string[] {
  const rest = usualRest(e.sets.map((s) => s.rest));
  const last = e.before[0];
  const change = last && against(e.sets, last.sets);
  const timed = e.kind === 'duration';
  return [
    `${i}. ${e.name} (${e.muscle.replace('_', ' ')}, ${e.equipment}${e.superset ? ', in a superset' : ''})`,
    `   Planned: ${e.planned.sets === null ? 'not in the template' : `${e.planned.sets} sets`}, rest ${e.planned.rest === null ? 'not set' : clock(e.planned.rest)}`,
    `   Today: ${e.sets
      .map((s) =>
        [
          setText(s, e.unit),
          s.rest === null ? null : `after ${clock(s.rest)} rest`,
          s.pulse === null ? null : `pulse ${s.pulse} before it`,
        ]
          .filter(Boolean)
          .join(', '),
      )
      .join('; ')}${rest === null ? '' : ` (rests about ${clock(rest)})`}`,
    ...(last && change
      ? [
          `   Against last time: ${[
            topWeight(e.sets) || topWeight(last.sets) ? `top weight ${signed(change.weight, `${Math.abs(change.weight)} ${e.unit}`)}` : null,
            timed ? `time ${signed(change.seconds, clock(Math.abs(change.seconds)))}` : `total reps ${signed(change.reps, String(Math.abs(change.reps)))}`,
            `sets ${signed(change.sets, String(Math.abs(change.sets)))}`,
            rest !== null && last.rest !== null ? `rests ${clock(rest)}, were ${clock(last.rest)}` : null,
          ]
            .filter(Boolean)
            .join('; ')}`,
        ]
      : ['   Never done before']),
    ...e.before.map(
      (b) =>
        `   ${daysAgo(b.days)}: ${b.sets.map((s) => setText(s, e.unit)).join('; ')}${b.rest === null ? '' : ` (rests about ${clock(b.rest)})`}`,
    ),
  ];
}

export function workoutReviewPrompt(request: WorkoutReviewRequest): string {
  const { unit, heart } = request;
  const totals = (t: { minutes: number; sets: number; volume: number }) =>
    `${t.minutes} min, ${t.sets} sets${t.volume ? `, ${t.volume} ${unit} lifted` : ''}`;
  return [
    `Goal: ${goalWords[request.goal]}. Workouts logged so far: ${request.logged}.`,
    `Workout: ${request.name}. Today: ${totals(request)}.`,
    ...(heart ? [`Pulse: average ${heart.average}, highest ${heart.highest}.`] : []),
    request.changeable ? 'Its template can be changed.' : 'It has no template, so it can’t be changed: give no changes.',
    '',
    `Times they did ${request.name} before, newest first:`,
    ...(request.before.length ? request.before.map((b) => `- ${daysAgo(b.days)}: ${totals(b)}`) : ['- none']),
    '',
    'Exercises, in the order done. Working sets only; rests are worked out from when each set was checked, so they’re about right, not exact:',
    ...request.exercises.flatMap(exerciseLines),
  ].join('\n');
}

export const workoutReviewSchema = object({
  sentences: {
    type: 'array',
    items: object({
      exercise: wholeOrNull,
      parts: { type: 'array', items: object({ text: { type: 'string' }, kind: { type: 'string', enum: [...partKinds] } }) },
    }),
  },
  changes: {
    type: 'array',
    items: object({ kind: { type: 'string', enum: [...workoutChangeKinds] }, exercise: whole, to: whole }),
  },
});

/** A review of one workout, counted against the account's allowance only if one came. */
export async function reviewWorkout(
  db: Db,
  ask: Ask,
  accountId: string,
  request: WorkoutReviewRequest,
  now: number,
): Promise<AiResult<WorkoutReview>> {
  const id = await reserve(db, accountId, 'workout', now, await markOf(accountId, 'workout', request));
  if (typeof id === 'string') return { ok: false, reason: id };
  let review: WorkoutReview | null = null;
  try {
    for (const effort of efforts) {
      review = checkWorkoutReview(
        await ask(workoutReviewSystem, workoutReviewPrompt(request), workoutReviewSchema, effort),
        request,
      );
      if (review) break;
    }
  } finally {
    if (!review) await release(db, id);
  }
  return review ? { ok: true, value: review } : { ok: false, reason: 'no_answer' };
}
