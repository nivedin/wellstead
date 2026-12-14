/**
 * Weekly Review's check: a few made-up weeks through the real prompt, printing what Claude proposed and
 * what `checkReview` kept. Spends real API money (the key from server/.dev.vars, never printed).
 *
 *   cd server && npx tsx eval/review-check.ts
 */
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';

import type { Muscle, TrainingGoal } from '../../src/db/enums';
import { exerciseLibrary } from '../../src/db/exercise-library';
import {
  checkReview,
  mainMuscles,
  type AiExercise,
  type ReviewRequest,
  type ReviewTemplate,
} from '../../src/lib/ai-protocol';
import { muscleWork } from '../../src/lib/muscle-work';
import { reviewPrompt, reviewSchema, reviewSystem } from '../src/ai';

const BUDGET = 0.5;

type Week = {
  label: string;
  goal: TrainingGoal;
  /** Template name to its exercises as [name, sets, reps]. */
  templates: Record<string, [string, number, number][]>;
  schedule: [number, string][];
  missed?: number[];
  stalls?: [string, number[]][];
  swaps?: string[];
};

const weeks: Week[] = [
  {
    label: 'upper/lower, hamstrings short, bench stalled',
    goal: 'muscle',
    templates: {
      Upper: [
        ['Bench Press (Barbell)', 3, 8],
        ['Bent-Over Row (Barbell)', 3, 8],
        ['Overhead Press (Barbell)', 3, 8],
        ['Lat Pulldown (Cable)', 3, 10],
      ],
      Lower: [
        ['Squat (Barbell)', 3, 8],
        ['Leg Press (Machine)', 3, 10],
        ['Lying Leg Curl (Machine)', 1, 12],
      ],
    },
    schedule: [
      [1, 'Upper'],
      [2, 'Lower'],
      [4, 'Upper'],
      [5, 'Lower'],
    ],
    stalls: [['Bench Press (Barbell)', [102, 105, 104, 103, 105]]],
    swaps: ['Incline Bench Press (Dumbbell)', 'Chest Press (Machine)', 'Chest Dip (Weighted)'],
  },
  {
    label: 'full body, Friday missed twice',
    goal: 'strength',
    templates: {
      'Full Body': [
        ['Squat (Barbell)', 3, 5],
        ['Bench Press (Barbell)', 3, 5],
        ['Bent-Over Row (Barbell)', 3, 6],
        ['Romanian Deadlift (Barbell)', 2, 6],
        ['Overhead Press (Barbell)', 2, 6],
      ],
    },
    schedule: [
      [1, 'Full Body'],
      [3, 'Full Body'],
      [5, 'Full Body'],
    ],
    missed: [5],
  },
  {
    label: 'push pull legs, chest far over',
    goal: 'muscle',
    templates: {
      Push: [
        ['Bench Press (Barbell)', 4, 8],
        ['Incline Bench Press (Dumbbell)', 4, 10],
        ['Cable Fly', 4, 12],
        ['Lateral Raise (Dumbbell)', 3, 15],
      ],
      Pull: [
        ['Pull-Up', 4, 8],
        ['Seated Cable Row', 4, 10],
      ],
      Legs: [
        ['Squat (Barbell)', 4, 8],
        ['Romanian Deadlift (Barbell)', 3, 10],
        ['Hip Thrust (Barbell)', 3, 10],
      ],
    },
    schedule: [
      [1, 'Push'],
      [2, 'Pull'],
      [3, 'Legs'],
      [4, 'Push'],
      [5, 'Pull'],
      [6, 'Legs'],
    ],
  },
  {
    label: 'fitness twice a week, back and quads short',
    goal: 'fitness',
    templates: {
      'Full Body': [
        ['Leg Extension (Machine)', 2, 15],
        ['Chest Press (Machine)', 2, 12],
        ['Lateral Raise (Dumbbell)', 2, 15],
        ['Plank', 2, 0],
      ],
    },
    schedule: [
      [2, 'Full Body'],
      [5, 'Full Body'],
    ],
    swaps: [
      'Lat Pulldown (Machine)',
      'Seated Row (Machine)',
      'Seated Leg Curl (Machine)',
      'Hip Thrust (Machine)',
      'Leg Press (Machine)',
    ],
  },
  {
    label: 'squat stalled, Wednesday missed, glutes short',
    goal: 'muscle',
    templates: {
      'Full Body A': [
        ['Squat (Barbell)', 3, 6],
        ['Bench Press (Barbell)', 3, 8],
        ['Lat Pulldown (Cable)', 3, 10],
      ],
      'Full Body B': [
        ['Leg Press (Machine)', 3, 10],
        ['Overhead Press (Barbell)', 3, 8],
        ['Seated Cable Row', 3, 10],
        ['Lying Leg Curl (Machine)', 3, 12],
      ],
    },
    schedule: [
      [1, 'Full Body A'],
      [3, 'Full Body B'],
      [5, 'Full Body A'],
    ],
    missed: [3],
    stalls: [['Squat (Barbell)', [140, 143, 141, 142, 140]]],
    swaps: [
      'Front Squat (Barbell)',
      'Hack Squat (Machine)',
      'Bulgarian Split Squat (Dumbbell)',
      'Hip Thrust (Barbell)',
      'Romanian Deadlift (Barbell)',
    ],
  },
];

function toRequest(week: Week): ReviewRequest {
  const exercises: AiExercise[] = [];
  const index = (name: string) => {
    const found = exerciseLibrary.find((e) => e.name === name);
    if (!found) throw new Error(`No library exercise ${name}`);
    let i = exercises.findIndex((e) => e.name === name);
    if (i < 0) {
      i =
        exercises.push({
          name,
          muscle: found.muscle,
          equipment: found.equipment,
          kind: found.kind as AiExercise['kind'],
        }) - 1;
    }
    return i;
  };
  const names = Object.keys(week.templates);
  const templates: ReviewTemplate[] = names.map((name) => ({
    name,
    exercises: week.templates[name].map(([exercise, sets, reps]) => ({
      exercise: index(exercise),
      sets,
      reps: reps || null,
    })),
  }));
  const sets = (days: [number, string][]) => {
    const total = new Map<Muscle, number>();
    for (const [, name] of days) {
      for (const [exercise, n] of week.templates[name]) {
        const e = exercises[index(exercise)];
        for (const [m, share] of Object.entries(muscleWork(e.name, e.muscle)) as [Muscle, number][]) {
          total.set(m, (total.get(m) ?? 0) + n * share);
        }
      }
    }
    return total;
  };
  const planned = sets(week.schedule);
  const done = sets(week.schedule.filter(([d]) => !week.missed?.includes(d)));
  const stalls = (week.stalls ?? []).map(([name, bests]) => ({ exercise: index(name), bests }));
  week.swaps?.forEach(index);
  return {
    goal: week.goal,
    unit: 'kg',
    muscles: mainMuscles.map((muscle) => ({
      muscle,
      done: Math.round((done.get(muscle) ?? 0) * 10) / 10,
      planned: Math.round((planned.get(muscle) ?? 0) * 10) / 10,
    })),
    stalls,
    missed: week.missed ?? [],
    templates,
    schedule: week.schedule.map(([weekday, name]) => ({ weekday, template: names.indexOf(name) })),
    exercises,
  };
}

const key = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
  .match(/^ANTHROPIC_API_KEY=(.+)$/m)?.[1]
  ?.trim();
if (!key) throw new Error('No ANTHROPIC_API_KEY in server/.dev.vars');
const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 180_000 });

let spent = 0;
const only = process.env.ONLY ? [weeks[Number(process.env.ONLY)]] : weeks;
for (const week of only) {
  if (spent >= BUDGET) break;
  const request = toRequest(week);
  const started = Date.now();
  const response = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 16_000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: reviewSystem,
    messages: [{ role: 'user', content: reviewPrompt(request) }],
    output_config: {
      format: { type: 'json_schema', schema: reviewSchema },
      effort: (process.env.EFFORT ?? 'medium') as 'medium' | 'high',
    },
  });
  const u = response.usage;
  const cost = (u.input_tokens * 2 + u.output_tokens * 10) / 1e6;
  spent += cost;
  const text = response.content.find((b) => b.type === 'text');
  const raw = text && text.type === 'text' ? JSON.parse(text.text) : null;
  const kept = checkReview(raw, request);
  if (process.env.ONLY)
    console.log('stop:', response.stop_reason, 'raw:', text && text.type === 'text' ? text.text : null);
  console.log(`\n### ${week.label}  (${((Date.now() - started) / 1000).toFixed(1)} s, ${(cost * 100).toFixed(2)}¢)`);
  console.log(
    'facts:',
    request.muscles.map((m) => `${m.muscle} ${m.done}/${m.planned}`).join(', '),
    request.missed.length ? `| missed ${request.missed}` : '',
  );
  for (const c of raw?.changes ?? []) {
    const ok = kept?.changes.some((k) => k.reason === c.reason?.trim()) ? 'KEPT   ' : 'DROPPED';
    const what =
      c.kind === 'move_day'
        ? `move day ${c.from} → ${c.to}`
        : `${c.kind} ${request.templates[c.template]?.name} · ${request.exercises[c.exercise]?.name}` +
          (c.kind === 'swap' ? ` → ${request.exercises[c.to]?.name}` : ` ${c.sets}`);
    console.log(`  ${ok} ${what} — ${c.reason}`);
  }
  if (!raw?.changes?.length) console.log('  (no changes)');
}
console.log(`\nspent $${spent.toFixed(3)}`);
