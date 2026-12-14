/**
 * Build My Program's eval: frozen requests through each model and effort, scored by the prompt's own rules.
 * Spends real API money (the key from server/.dev.vars, never printed). Stops once `BUDGET` is spent.
 *
 *   cd server && npx tsx eval/program-eval.ts [out.json] [config…]
 *
 * Configs: sonnet-high sonnet-medium sonnet-low haiku (all four when none are named). TRIALS=n repeats each.
 */
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync, writeFileSync } from 'node:fs';

import { exerciseLibrary } from '../../src/db/exercise-library';
import type { Equipment, Muscle, TrainingGoal } from '../../src/db/enums';
import { checkProgram, type Experience, type Program, type ProgramRequest } from '../../src/lib/ai-protocol';
import { programPrompt, programSchema, programSystem } from '../src/ai';

const BUDGET = 5;
const TRIALS = Number(process.env.TRIALS ?? 2);
const PARALLEL = 4;

type Config = { name: string; model: string; effort?: 'low' | 'medium' | 'high'; fallback: boolean };
const configs: Config[] = [
  { name: 'sonnet-high', model: 'claude-sonnet-5-5', effort: 'high', fallback: true },
  { name: 'sonnet-medium', model: 'claude-sonnet-5-5', effort: 'medium', fallback: true },
  { name: 'sonnet-low', model: 'claude-sonnet-5-5', effort: 'low', fallback: true },
  // Its default effort; Haiku has no server-side fallback.
  { name: 'haiku', model: 'claude-haiku-5-5', fallback: false },
];

/** Dollars per million tokens, from the Pricing page on 2026-12-14. */
const prices: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

const kits: Record<string, Equipment[]> = {
  gym: ['barbell', 'dumbbell', 'machine', 'cable', 'kettlebell', 'bodyweight', 'band'],
  garage: ['barbell', 'dumbbell', 'bodyweight'],
  home: ['dumbbell', 'bodyweight', 'band'],
  bodyweight: ['bodyweight'],
  machines: ['machine', 'cable', 'bodyweight'],
  kettlebell: ['kettlebell', 'bodyweight'],
};

const cases: [TrainingGoal, number, Experience, keyof typeof kits][] = [
  ['muscle', 4, 'intermediate', 'gym'],
  ['muscle', 6, 'advanced', 'gym'],
  ['muscle', 3, 'beginner', 'machines'],
  ['muscle', 5, 'intermediate', 'home'],
  ['muscle', 2, 'beginner', 'bodyweight'],
  ['muscle', 4, 'advanced', 'garage'],
  ['muscle', 3, 'intermediate', 'kettlebell'],
  ['strength', 3, 'beginner', 'garage'],
  ['strength', 4, 'intermediate', 'gym'],
  ['strength', 5, 'advanced', 'gym'],
  ['strength', 2, 'intermediate', 'garage'],
  ['strength', 3, 'beginner', 'home'],
  ['strength', 4, 'advanced', 'bodyweight'],
  ['strength', 6, 'advanced', 'garage'],
  ['fitness', 2, 'beginner', 'home'],
  ['fitness', 3, 'beginner', 'bodyweight'],
  ['fitness', 3, 'intermediate', 'gym'],
  ['fitness', 4, 'intermediate', 'kettlebell'],
  ['fitness', 5, 'advanced', 'machines'],
  ['fitness', 6, 'beginner', 'gym'],
];

const requests: ProgramRequest[] = cases.map(([goal, days, experience, kit]) => ({
  goal,
  days,
  experience,
  exercises: exerciseLibrary
    .filter((e) => e.muscle !== 'cardio' && kits[kit].includes(e.equipment))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, muscle, equipment, kind }) => ({
      name,
      muscle,
      equipment,
      kind: kind as ProgramRequest['exercises'][number]['kind'],
    })),
}));
const kitOf = (i: number) => cases[i][3];

// The rules the prompt gives, checked.
const weekly: Record<TrainingGoal, number> = { muscle: 12, strength: 8, fitness: 6 };
const repRange: Record<TrainingGoal, [number, number]> = { muscle: [5, 15], strength: [1, 12], fitness: [8, 20] };
const perWorkout: Record<Experience, [number, number]> = { beginner: [3, 6], intermediate: [4, 7], advanced: [5, 8] };
const main: Muscle[] = ['chest', 'back', 'quads'];

export type Scores = {
  /** Main muscles (chest, back, quads; hamstrings with glutes) whose weekly sets are within reason for the goal. */
  volume: number;
  /** Exercises whose reps (timed ones excepted) fit the goal. */
  reps: number;
  /** Workouts whose exercise count fits the experience. */
  size: number;
  /** Pairs of back-to-back training days that don't both work the same main muscle hard. */
  recovery: number;
};

function score(request: ProgramRequest, program: Program): Scores {
  const muscleOf = (i: number) => request.exercises[i].muscle;
  const setsOn = (workout: number, muscles: Muscle[]) =>
    program.workouts[workout].exercises
      .filter((e) => muscles.includes(muscleOf(e.exercise)))
      .reduce((n, e) => n + e.sets, 0);
  const weekSets = (muscles: Muscle[]) => program.week.reduce((n, d) => n + setsOn(d.workout, muscles), 0);

  const target = weekly[request.goal];
  // Only muscles the equipment can train count.
  const groups: [Muscle[], number][] = [
    ...main.map((m): [Muscle[], number] => [[m], 1]),
    [['hamstrings', 'glutes'], 1.5],
  ];
  const trainable = groups.filter(([ms]) => request.exercises.some((e) => ms.includes(e.muscle)));
  const volumeOk = trainable.filter(([ms, k]) => {
    const n = weekSets(ms);
    return n >= target * k * 0.5 && n <= target * k * 1.75;
  });

  const all = program.workouts.flatMap((w) => w.exercises);
  const counted = all.filter((e) => e.reps != null);
  const [lo, hi] = repRange[request.goal];
  const repsOk = counted.filter((e) => e.reps! >= lo && e.reps! <= hi);

  const [min, max] = perWorkout[request.experience];
  const sizeOk = program.workouts.filter((w) => w.exercises.length >= min && w.exercises.length <= max);

  const days = program.week.map((d) => d.weekday).sort((a, b) => a - b);
  const pairs: [number, number][] = [];
  for (const d of days) {
    const next = (d + 1) % 7;
    const other = program.week.find((x) => x.weekday === next);
    if (other) pairs.push([program.week.find((x) => x.weekday === d)!.workout, other.workout]);
  }
  const hard = (w: number, m: Muscle) => setsOn(w, [m]) >= 4;
  const recoveryOk = pairs.filter(([a, b]) => !main.some((m) => hard(a, m) && hard(b, m)));

  const share = (ok: number, of: number) => (of === 0 ? 1 : ok / of);
  return {
    volume: share(volumeOk.length, trainable.length),
    reps: share(repsOk.length, counted.length),
    size: share(sizeOk.length, program.workouts.length),
    recovery: share(recoveryOk.length, pairs.length),
  };
}

const key = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
  .match(/^ANTHROPIC_API_KEY=(.+)$/m)?.[1]
  ?.trim();
if (!key) throw new Error('No ANTHROPIC_API_KEY in server/.dev.vars');
const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 180_000 });

type Result = {
  config: string;
  case: number;
  trial: number;
  valid: boolean;
  scores: Scores | null;
  cost: number;
  seconds: number;
  input: number;
  output: number;
  thinking: number | null;
  stop: string | null;
  program: Program | null;
  error?: string;
};

let spent = 0;

async function run(config: Config, i: number, trial: number): Promise<Result> {
  const request = requests[i];
  const started = Date.now();
  const base = { config: config.name, case: i, trial };
  if (spent >= BUDGET) {
    return {
      ...base,
      valid: false,
      scores: null,
      cost: 0,
      seconds: 0,
      input: 0,
      output: 0,
      thinking: null,
      stop: null,
      program: null,
      error: 'budget',
    };
  }
  try {
    const response = await client.beta.messages.create({
      model: config.model,
      max_tokens: 16_000,
      ...(config.fallback && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      system: programSystem,
      messages: [{ role: 'user', content: programPrompt(request) }],
      output_config: {
        format: { type: 'json_schema', schema: programSchema },
        ...(config.effort && { effort: config.effort }),
      },
    });
    const p = prices[config.model];
    const u = response.usage;
    const cost =
      (u.input_tokens * p.input +
        u.output_tokens * p.output +
        (u.cache_read_input_tokens ?? 0) * p.cacheRead +
        (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
      1e6;
    spent += cost;
    const text = response.content.find((b) => b.type === 'text');
    let parsed: unknown = null;
    try {
      parsed = text && text.type === 'text' ? JSON.parse(text.text) : null;
    } catch {
      parsed = null;
    }
    const program = response.stop_reason === 'end_turn' ? checkProgram(parsed, request) : null;
    return {
      ...base,
      valid: program !== null,
      scores: program ? score(request, program) : null,
      cost,
      seconds: (Date.now() - started) / 1000,
      input: u.input_tokens,
      output: u.output_tokens,
      thinking: u.output_tokens_details?.thinking_tokens ?? null,
      stop: response.stop_reason,
      program,
    };
  } catch (e) {
    return {
      ...base,
      valid: false,
      scores: null,
      cost: 0,
      seconds: (Date.now() - started) / 1000,
      input: 0,
      output: 0,
      thinking: null,
      stop: null,
      program: null,
      error: String(e).slice(0, 200),
    };
  }
}

async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await jobs[i]();
      }
    }),
  );
  return out;
}

const [outPath = 'eval-results.json', ...names] = process.argv.slice(2);
const chosen = names.length ? configs.filter((c) => names.includes(c.name)) : configs;
const results: Result[] = [];
// One configuration at a time, every case, so they're compared on the same footing.
for (const config of chosen) {
  const jobs = requests.flatMap((_, i) => Array.from({ length: TRIALS }, (_, t) => () => run(config, i, t)));
  const done = await pool(jobs, PARALLEL);
  results.push(...done);
  const ok = done.filter((r) => r.valid);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  const s = (k: keyof Scores) => mean(ok.map((r) => r.scores![k]));
  console.log(
    `${config.name.padEnd(14)} valid ${ok.length}/${done.length}  volume ${s('volume').toFixed(2)}  reps ${s('reps').toFixed(2)}  size ${s('size').toFixed(2)}  recovery ${s('recovery').toFixed(2)}  ` +
      `cost ${(mean(done.map((r) => r.cost)) * 100).toFixed(2)}¢  time ${mean(done.map((r) => r.seconds)).toFixed(1)}s  thinking ${mean(done.map((r) => r.thinking ?? 0)).toFixed(0)}  ` +
      `errors ${done.filter((r) => r.error).length}  spent $${spent.toFixed(2)}`,
  );
  writeFileSync(
    outPath,
    JSON.stringify({ requests: requests.map((r, i) => ({ ...r, kit: kitOf(i) })), results }, null, 1),
  );
}
