/**
 * Reads photos of workouts with Claude, to see the prompt copy them and place each line before it ships. Spends real
 * API money: about 3 cents a photo. Run with
 * `npx tsx --env-file=.dev.vars eval/photo-try.ts photo.jpg…`; each JPEG's longest side at most 1800 pixels.
 * Writes what it read beside each photo, as `photo.json`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

import { openTestDb } from '../../src/db/test-db';
import { listLibrary, toAiExercises } from '../../src/db/program';
import { checkPhoto, type PhotoRequest } from '../../src/lib/photo-protocol';
import { claude, photoPrompt, photoSchema, photoSystem } from '../src/ai';

const key = process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('No ANTHROPIC_API_KEY');

const library = await listLibrary(await openTestDb());
const ask = claude(key, 'photo');
for (const file of process.argv.slice(2)) {
  const size = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  const [width, height] = [/pixelWidth: (\d+)/, /pixelHeight: (\d+)/].map((r) => Number(r.exec(size)?.[1]));
  const request: PhotoRequest = {
    photo: readFileSync(file, 'base64'),
    width,
    height,
    unit: 'kg',
    exercises: toAiExercises(library),
  };
  const started = Date.now();
  const raw = await ask(photoSystem, { photo: request.photo, text: photoPrompt(request) }, photoSchema, 'medium');
  const read = checkPhoto(raw, request);
  console.log(`\n=== ${file.split('/').pop()} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  writeFileSync(file.replace(/\.jpg$/, '.json'), JSON.stringify(read, null, 1));
  if (!read || typeof read === 'string') {
    console.log(read ?? 'Not usable');
    continue;
  }
  console.log(`${read.name}; week ${JSON.stringify(read.week)}`);
  for (const w of read.workouts) {
    console.log(`  ${w.name} ${w.box ? '' : '(no place)'}`);
    for (const e of w.exercises) {
      const sets = e.sets.map((s) => `${s.tag === 'normal' ? '' : `${s.tag}:`}${s.seconds != null ? `${s.seconds}s` : (s.reps ?? '?')}${s.reps_high ? `-${s.reps_high}` : ''}${s.weight_kg != null ? `@${s.weight_kg}` : ''}`);
      console.log(
        `    ${e.exercise === null ? `?? "${e.line}"` : library[e.exercise].name}: ${sets.join(' ')}`,
        [e.superset && `SS ${e.superset}`, e.rest_seconds != null && `rest ${e.rest_seconds}`, e.note, e.box ? '' : 'no place', e.unsure && JSON.stringify(e.unsure)].filter(Boolean).join(' · '),
      );
    }
  }
}
