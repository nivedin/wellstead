/**
 * Three real Paste a Program requests against Claude, to see the prompt copy programs before it ships. Spends real
 * API money (the key from server/.dev.vars, never printed): about 4 cents a paste. Run with `npx tsx eval/paste-try.ts`.
 */
import { readFileSync } from 'node:fs';

import { openTestDb } from '../../src/db/test-db';
import { listLibrary, toAiExercises } from '../../src/db/program';
import { claude, pastePrompt, pasteSchema, pasteSystem } from '../src/ai';
import { checkPasted, type PasteRequest } from '../../src/lib/ai-protocol';

const key = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
  .match(/^ANTHROPIC_API_KEY=(.+)$/m)?.[1]
  ?.trim();
if (!key) throw new Error('No ANTHROPIC_API_KEY in server/.dev.vars');

const pastes = [
  `Coach Mike — Hypertrophy Block 1 (4 days)

Day 1 – Upper
1. BB Bench: 2 warm-up sets, then 3x6-8 @ RPE 8, rest 2-3 min
2. A1) SA DB Row 3x10-12 each side
   A2) Incline DB Press 3x10-12, 3-1-1 tempo
3. Lat Pulldown 12/10/8 + drop set
4. Lateral raises 3x15-20
5. Skull crushers SS w/ EZ curls 3x12

Day 2 – Lower
- Back Squat 4x5 (last set AMRAP)
- RDL 3x8, pause at knee
- BSS 3x10/leg
- Leg curl 3x12
- Standing calf raise 4x15
- Hanging leg raise 3x10`,
  `Stronglifts-ish, Mon/Wed/Fri alternating
Workout A (Monday): Squat 5x5 225lb, Bench 5x5 155, Barbell row 5x5 135
Workout B (Wednesday): Squat 5x5, OHP 5x5 95lb, Deadlift 1x5 275
Week 2+: add 5 lb each session`,
  `PPL — 3 days

Push
Bench Press 4x6-8
Incline DB Press 3x8-12
Cable Y-Raise 3x15
Tricep Pushdown 3x10-12, 60s rest

Pull
Deadlift 3x5 @ 80%
Weighted Pull-ups 4x6
Chest Supported Row 3x10
Hammer Curls 3x12

Legs
Squat 4x5 @ 75-80%
RDL 3x8
Leg Press 3x10-15
Calf Raise 4x15
Plank 3x45s`,
];

const db = await openTestDb();
const library = await listLibrary(db);
const ask = claude(key, 'paste');
for (const text of pastes) {
  const request: PasteRequest = { text, unit: 'lb', exercises: toAiExercises(library) };
  const started = Date.now();
  const raw = await ask(pasteSystem, pastePrompt(request), pasteSchema, 'high');
  const pasted = checkPasted(raw, request);
  console.log(`\n=== ${text.split('\n')[0]} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  if (!pasted) {
    console.log('Not usable');
    continue;
  }
  console.log(`${pasted.name}; week ${JSON.stringify(pasted.week)}`);
  for (const w of pasted.workouts) {
    console.log(`  ${w.name}`);
    for (const e of w.exercises) {
      const name = e.exercise === null ? `?? "${e.line}"` : library[e.exercise].name;
      const sets = e.sets
        .map((s) => {
          const amount = s.seconds != null ? `${s.seconds}s` : `${s.reps ?? '?'}${s.reps_high ? `-${s.reps_high}` : ''}`;
          const load = s.weight_kg != null ? `@${s.weight_kg}kg` : s.percent != null ? `@${s.percent}%` : '';
          return `${s.tag === 'normal' ? '' : `${s.tag}:`}${amount}${load}`;
        })
        .join(' ');
      const extra = [
        e.superset && `SS ${e.superset}`,
        e.rest_seconds != null && `rest ${e.rest_seconds}`,
        e.note && `note: ${e.note}`,
        e.doubt && `doubt: ${e.doubt}`,
      ].filter(Boolean);
      console.log(`    ${name}: ${sets} ${extra.join(' · ')}`);
    }
  }
}
