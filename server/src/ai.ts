import Anthropic from '@anthropic-ai/sdk';

import { checkProgram, type Program, type ProgramRequest } from '../../src/lib/ai-protocol';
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
