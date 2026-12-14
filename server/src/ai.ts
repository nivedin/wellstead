import Anthropic from '@anthropic-ai/sdk';

import {
  checkProgram,
  changeKinds,
  checkReview,
  MAX_CHANGES,
  setRange,
  type Program,
  type ProgramRequest,
  type Review,
  type ReviewRequest,
} from '../../src/lib/ai-protocol';
import type { TrainingGoal } from '../../src/db/enums';
import type { Db } from './accounts';

export type AiKind = 'program' | 'review';

/** Requests of each kind an account without a plan may make, ever: its free try. */
const FREE = 1;

/**
 * Records a request about to be made, if the account may make it: its id, or null when it has none
 * left. One statement, so two requests at once can't both take the last one.
 */
export async function reserve(db: Db, accountId: string, kind: AiKind, now: number): Promise<number | null> {
  const row = await db
    .prepare(
      `INSERT INTO ai_request (account_id, kind, created_at)
       SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM ai_request WHERE account_id = ?1 AND kind = ?2) < ?4
       RETURNING id`,
    )
    .bind(accountId, kind, now, FREE)
    .first<{ id: number }>();
  return row?.id ?? null;
}

/** Gives back a request that got no answer. */
export async function release(db: Db, id: number): Promise<void> {
  await db.prepare('DELETE FROM ai_request WHERE id = ?').bind(id).run();
}

export type Effort = 'medium' | 'high';

/** Asks Claude, answering with the JSON it wrote to `schema`, or null when it gave none. */
export type Ask = (system: string, prompt: string, schema: Record<string, unknown>, effort: Effort) => Promise<unknown>;

const MODEL = 'claude-sonnet-5-5';

export function claude(apiKey: string, label: AiKind): Ask {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 120_000 });
  return async (system, prompt, schema, effort) => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16_000,
      // A request a safety check declines is run again on the model Anthropic picks for it.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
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
  fitness: 'general fitness',
};

export const programSystem = `You design weight training programs for Wellstead, a workout logging app. You're given a person's goal, how many days a week they train, their experience, and a numbered list of the exercises they have the equipment for. Write the program: a few workouts, and which day of the week each is done.

Rules:
- Use only exercises from the list, by their number.
- Plan exactly as many training days as asked. Weekdays are numbered 0 for Sunday to 6 for Saturday. Spread the days through the week so a muscle trained hard gets at least a day's rest before it's trained again.
- A workout can be done on more than one day of the week, as in a full-body A/B split or an upper/lower split done twice. Every workout must be done at least once.
- Weekly working sets for each main muscle (chest, back, shoulders, quads, hamstrings, glutes): 10–14 to build muscle, 6–10 to get stronger, 4–8 for general fitness. Arms, calves and abs get fewer. Count a muscle's sets across the whole week, adding every day its workout is done, and check each total is in range before answering. When the days and workout sizes can't reach the range, come as close as they allow.
- Reps: to get stronger, 3–6 on the first one or two compound lifts and 6–10 on the rest; to build muscle, 6–12; for general fitness, 10–15.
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

export type AiResult<T> = { ok: true; value: T } | { ok: false; reason: 'no_allowance' | 'no_answer' };

/** A program for the request, counted against the account's allowance only if one came. */
export async function buildProgram(
  db: Db,
  ask: Ask,
  accountId: string,
  request: ProgramRequest,
  now: number,
): Promise<AiResult<Program>> {
  const id = await reserve(db, accountId, 'program', now);
  if (id === null) return { ok: false, reason: 'no_allowance' };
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
  const id = await reserve(db, accountId, 'review', now);
  if (id === null) return { ok: false, reason: 'no_allowance' };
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
