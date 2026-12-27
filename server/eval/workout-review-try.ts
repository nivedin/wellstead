/**
 * Reviews made-up workouts with Claude, to read the briefs it writes before they ship, and see how many pass the
 * check. Spends real API money: about 2 cents a review. Run with
 * `npx tsx --env-file=.dev.vars eval/workout-review-try.ts [times]`.
 */
import type { Equipment, MuscleGroup } from '../../src/db/enums';
import {
  checkWorkoutReview,
  isWorkoutReviewRequest,
  sentenceText,
  type ReviewedExercise,
  type WorkoutReviewRequest,
} from '../../src/lib/workout-review-protocol';
import { claude, workoutReviewPrompt, workoutReviewSchema, workoutReviewSystem } from '../src/ai';

const key = process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('No ANTHROPIC_API_KEY');

type Before = [days: number, weight: number | null, reps: number[], rest: number | null];
const lift = (
  name: string,
  muscle: MuscleGroup,
  equipment: Equipment,
  planned: [sets: number, rest: number],
  [weight, reps, rest]: [number | null, number[], number | (number | null)[] | null],
  before: Before[],
  more: { superset?: boolean; pulse?: number[]; unit?: 'kg' | 'lb' } = {},
): ReviewedExercise => ({
  name,
  muscle,
  equipment,
  kind: 'weight_reps',
  unit: more.unit ?? 'kg',
  planned: { sets: planned[0], rest: planned[1] },
  superset: more.superset ?? false,
  sets: reps.map((r, i) => ({
    weight,
    reps: r,
    seconds: null,
    rest: Array.isArray(rest) ? rest[i] : i === 0 ? null : rest,
    pulse: more.pulse?.[i] ?? null,
  })),
  before: before.map(([days, w, r, b]) => ({
    days,
    rest: b,
    sets: r.map((x) => ({ weight: w, reps: x, seconds: null })),
  })),
});

const totals = (minutes: number, exercises: ReviewedExercise[], before: [number, number, number, number][]) => ({
  minutes,
  sets: exercises.flatMap((e) => e.sets).length,
  volume: exercises.flatMap((e) => e.sets).reduce((v, s) => v + (s.weight ?? 0) * (s.reps ?? 0), 0),
  exercises,
  before: before.map(([days, m, sets, volume]) => ({ days, minutes: m, sets, volume })),
});

const push = [
  lift('Bench Press (Barbell)', 'chest', 'barbell', [4, 120], [80, [8, 8, 8, 8], 125], [[7, 77.5, [8, 8, 8, 8], 120], [14, 77.5, [8, 8, 7, 7], 118], [21, 75, [8, 8, 8, 8], 120]]),
  lift('Incline Bench Press (Dumbbell)', 'chest', 'dumbbell', [3, 90], [30, [10, 8, 6], 70], [[7, 30, [10, 10, 9], 120], [14, 30, [10, 9, 8], 110]], { pulse: [128, 138, 141] }),
  lift('Shoulder Press (Dumbbell)', 'shoulders', 'dumbbell', [3, 90], [22, [10, 10, 9], 95], [[7, 22, [10, 10, 9], 95]]),
  lift('Lateral Raise (Dumbbell)', 'shoulders', 'dumbbell', [3, 60], [10, [15, 15, 15], 62], [[7, 10, [15, 14, 14], 60], [14, 10, [14, 13, 12], 60], [28, 10, [12, 11, 10], 60]]),
  lift('Triceps Pushdown (Cable)', 'triceps', 'cable', [3, 60], [25, [12, 12, 12], 60], [[7, 25, [12, 12, 12], 60]]),
];

const base = { goal: 'muscle', unit: 'kg', logged: 62, heart: null, changeable: true } as const;
const samples: [string, WorkoutReviewRequest][] = [
  ['Push A, short rests on incline, with pulse', { ...base, name: 'Push A', heart: { average: 121, highest: 152 }, ...totals(48, push, [[7, 52, 16, 6800], [14, 51, 16, 6620], [21, 53, 16, 6500]]) }],
  ['Everything held', {
    ...base, name: 'Pull A',
    ...totals(50, [
      lift('Deadlift (Barbell)', 'back', 'barbell', [3, 180], [140, [5, 5, 5], 185], [[7, 137.5, [5, 5, 5], 180], [14, 135, [5, 5, 5], 180]]),
      lift('Lat Pulldown (Cable)', 'back', 'cable', [3, 90], [65, [10, 10, 10], 90], [[7, 65, [10, 10, 9], 92]]),
      lift('Bicep Curl (Dumbbell)', 'biceps', 'dumbbell', [3, 60], [14, [12, 11, 10], 60], [[7, 14, [12, 11, 10], 60]]),
    ], [[7, 51, 9, 4700], [14, 50, 9, 4500]]),
  }],
  ['A bad day, less sets and lighter', {
    ...base, name: 'Legs', goal: 'strength',
    ...totals(37, [
      lift('Squat (Barbell)', 'quads', 'barbell', [5, 180], [100, [5, 4, 3], 150], [[7, 105, [5, 5, 5, 5, 5], 180], [14, 102.5, [5, 5, 5, 5, 5], 185]]),
      lift('Romanian Deadlift (Barbell)', 'hamstrings', 'barbell', [3, 120], [80, [8, 8], 100], [[7, 80, [8, 8, 8], 120]]),
    ], [[7, 58, 8, 4545], [14, 57, 8, 4480]]),
  }],
  ['The very first workout, a beginner', {
    ...base, name: 'Full Body', goal: 'fitness', logged: 1, changeable: false,
    ...totals(41, [
      lift('Leg Press (Machine)', 'quads', 'machine', [3, 90], [60, [12, 12, 12], 100], []),
      lift('Chest Press (Machine)', 'chest', 'machine', [3, 90], [25, [12, 10, 8], 95], []),
      lift('Seated Row (Cable)', 'back', 'cable', [3, 90], [30, [12, 12, 11], 90], []),
    ], []),
  }],
  ['Supersets, in pounds, no rests known', {
    ...base, name: 'Arms', unit: 'lb',
    ...totals(31, [
      lift('Bicep Curl (Barbell)', 'biceps', 'barbell', [4, 60], [65, [12, 10, 8, 7], null], [[6, 65, [12, 11, 10, 9], null]], { superset: true, unit: 'lb' }),
      lift('Skullcrusher (Barbell)', 'triceps', 'barbell', [4, 60], [60, [12, 12, 11, 10], null], [[6, 55, [12, 12, 12, 11], null]], { superset: true, unit: 'lb' }),
    ], [[6, 36, 8, 5400]]),
  }],
  ['Bodyweight, climbing for weeks', {
    ...base, name: 'Home', logged: 18, goal: 'fitness',
    ...totals(22, [
      lift('Push Up', 'chest', 'bodyweight', [3, 60], [null, [18, 15, 14], 65], [[3, null, [16, 14, 13], 62], [10, null, [13, 12, 10], 60], [24, null, [10, 8, 7], 60]]),
      lift('Squat', 'quads', 'bodyweight', [3, 60], [null, [25, 25, 25], 60], [[3, null, [25, 25, 25], 60], [10, null, [25, 25, 25], 60], [24, null, [20, 20, 20], 60]]),
    ], [[3, 21, 6, 0], [10, 21, 6, 0], [24, 20, 6, 0]]),
  }],
];

const ask = claude(key, 'workout');
const times = Number(process.argv[2] ?? 1);
for (const [title, request] of samples) {
  if (!isWorkoutReviewRequest(request)) throw new Error(`${title} isn’t a request the server takes`);
  for (let i = 0; i < times; i++) {
    const started = Date.now();
    const raw = (await ask(workoutReviewSystem, workoutReviewPrompt(request), workoutReviewSchema, 'medium')) as {
      sentences: { parts: { text: string }[] }[];
      changes: unknown[];
    };
    const review = checkWorkoutReview(raw, request);
    console.log(`\n=== ${title}: ${review ? 'ok' : 'REFUSED'} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    if (review) {
      for (const s of review.sentences) {
        console.log(`  [${s.exercise ?? '-'}] ${s.parts.map((p) => (p.kind === 'fact' ? `*${p.text}*` : p.kind === 'next' ? `>${p.text}<` : p.text)).join(' ')}`);
      }
      console.log('  changes', JSON.stringify(review.changes));
    } else {
      console.log(`  ${raw?.sentences?.map((s) => sentenceText(s.parts)).join(' ')}\n  ${JSON.stringify(raw?.changes)}`);
    }
  }
}
