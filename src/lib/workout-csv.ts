import type { ExerciseKind, SetTag, Unit } from '@/db/types';

import { csvField, parseCsv } from './csv';
import { fromDisplayWeight } from './units';

export type ImportedSet = {
  tag: SetTag;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  rpe: number | null;
};

export type ImportedExercise = {
  name: string;
  notes: string;
  /** Exercises in the same workout with the same key form a superset. */
  superset: string | null;
  sets: ImportedSet[];
};

export type ImportedWorkout = {
  name: string;
  notes: string;
  started_at: number;
  ended_at: number;
  exercises: ImportedExercise[];
};

export type ParsedFile = {
  /** The app it came from, as shown to the user. */
  source: string;
  /** Strong's file doesn't say whether weights are kg or lb, so the unit has to be chosen. */
  unitKnown: boolean;
  workouts: ImportedWorkout[];
  /** Rows that couldn't be read. */
  skippedRows?: number;
};

export const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Reads the date formats these apps write, in local time:
 * "2024-06-28 18:05:00", "2024-06-28T18:05", "2024-06-28 06:05:00 pm", "28 Jun 2024, 18:05", "Jun 28, 2024, 6:05 PM".
 */
export function parseDate(text: string): number | null {
  const t = text.trim();
  const time = (h: string, min: string, ampm?: string) => {
    let hour = +h % 24;
    if (ampm?.toLowerCase() === 'pm' && hour < 12) hour += 12;
    if (ampm?.toLowerCase() === 'am' && hour === 12) hour = 0;
    return [hour, +min] as const;
  };

  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm])\b)?/.exec(t);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], ...time(m[4], m[5], m[7]), +(m[6] ?? 0)).getTime();

  m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})(?:\s*([AaPp][Mm]))?/.exec(t);
  if (m) {
    const month = months.indexOf(m[2].toLowerCase());
    if (month >= 0) return new Date(+m[3], month, +m[1], ...time(m[4], m[5], m[6])).getTime();
  }

  m = /^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2})(?:\s*([AaPp][Mm]))?/.exec(t);
  if (m) {
    const month = months.indexOf(m[1].toLowerCase());
    if (month >= 0) return new Date(+m[3], month, +m[2], ...time(m[4], m[5], m[6])).getTime();
  }
  return null;
}

/** Strong's durations: "1h 5m", "45m", "50s", or plain seconds. A day at most, whatever the file says. */
export function parseStrongDuration(text: string): number {
  const t = text.trim();
  let seconds = 0;
  if (/^\d+$/.test(t)) seconds = +t;
  else for (const [, n, u] of t.matchAll(/(\d+)\s*([hms])/g)) seconds += +n * { h: 3600, m: 60, s: 1 }[u as 'h' | 'm' | 's'];
  return Math.min(seconds, 24 * 3600);
}

/** A number written in digits. Null for anything else `Number` would read, as "Infinity", "0x10" and "1e9" are. */
export const number = (text: string | undefined) => {
  if (text == null) return null;
  // "1,234.5" has a thousands comma; "62,5" a decimal one.
  const digits = (text.includes('.') ? text.replace(/,/g, '') : text.replace(',', '.')).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(digits)) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
};

/** Reps and seconds, which are whole: "7.5", half of the last one, is 7 done. */
export const whole = (text: string | undefined) => {
  const value = number(text);
  return value === null ? null : Math.floor(value);
};

/** Recognises a Hevy or Strong export by its header row. Null when it's neither. */
export function parseWorkoutCsv(text: string, strongUnit: Unit = 'kg'): ParsedFile | null {
  const [header, ...rows] = parseCsv(text);
  if (!header) return null;
  const names = header.map((h) => h.trim().toLowerCase());
  const col = (name: string) => names.indexOf(name);

  if (col('exercise_title') >= 0 && col('start_time') >= 0)
    return { source: 'Hevy', unitKnown: true, workouts: hevy(rows, col) };
  // Its names since 2026 are any app's, but for the workout's length.
  if ((col('exercise name') >= 0 && col('workout name') >= 0) || (col('exercise') >= 0 && col('workout duration (s)') >= 0)) {
    return strong(rows, names, strongUnit);
  }
  return null;
}

type Col = (name: string) => number;

/** Rows grouped into workouts and exercises, in file order. */
export function group(
  rows: string[][],
  read: (row: string[]) => {
    workoutKey: string;
    workout: Omit<ImportedWorkout, 'exercises'>;
    exercise: Omit<ImportedExercise, 'sets'>;
    set: ImportedSet | null;
  } | null,
): ImportedWorkout[] {
  const workouts = new Map<string, ImportedWorkout>();
  for (const row of rows) {
    const r = read(row);
    if (!r) continue;
    let workout = workouts.get(r.workoutKey);
    if (!workout) {
      workout = { ...r.workout, exercises: [] };
      workouts.set(r.workoutKey, workout);
    }
    // A new block starts whenever the exercise changes; the same exercise later is a new block.
    let exercise = workout.exercises.at(-1);
    if (!exercise || exercise.name !== r.exercise.name) {
      exercise = { ...r.exercise, sets: [] };
      workout.exercises.push(exercise);
    }
    exercise.notes ||= r.exercise.notes;
    if (r.set) exercise.sets.push(r.set);
  }
  return [...workouts.values()]
    .map((w) => ({ ...w, exercises: w.exercises.filter((e) => e.sets.length > 0) }))
    .filter((w) => w.exercises.length > 0);
}

export const hasValue = (s: ImportedSet) => (s.weight_kg ?? 0) !== 0 || (s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0;

function hevy(rows: string[][], col: Col): ImportedWorkout[] {
  const lbs = col('weight_lbs') >= 0;
  const weightCol = lbs ? col('weight_lbs') : col('weight_kg');
  const tags: Record<string, SetTag> = { warmup: 'warmup', dropset: 'drop', failure: 'failure' };
  return group(rows, (row) => {
    // Without the apostrophe `csvField` puts before text a spreadsheet would run, so an export reads back as it was.
    const get = (name: string) => (row[col(name)]?.trim() ?? '').replace(/^'(?=[=+\-@])/, '');
    const started = parseDate(get('start_time'));
    if (started == null || !get('exercise_title')) return null;
    const weight = number(row[weightCol]);
    const set: ImportedSet = {
      tag: tags[get('set_type').toLowerCase()] ?? 'normal',
      weight_kg: weight == null ? null : fromDisplayWeight(weight, lbs ? 'lb' : 'kg'),
      reps: whole(get('reps')),
      seconds: whole(get('duration_seconds')),
      rpe: number(get('rpe')),
    };
    return {
      workoutKey: `${get('title')}\u0000${get('start_time')}`,
      workout: {
        name: get('title') || 'Workout',
        notes: get('description'),
        started_at: started,
        ended_at: parseDate(get('end_time')) ?? started,
      },
      exercise: {
        name: get('exercise_title'),
        notes: get('exercise_notes'),
        superset: get('superset_id') || null,
      },
      set: hasValue(set) ? set : null,
    };
  });
}

/**
 * What Strong has called its columns: on iPhone, on Android, with the units in the names, and since 2026, when both
 * phones' files became one. The first of each that a file has is the one.
 */
const strongColumns = {
  date: ['date'],
  workout: ['workout name', 'workout'],
  length: ['workout duration', 'workout duration (s)', 'duration', 'duration (sec)'],
  exercise: ['exercise name', 'exercise'],
  superset: ['group'],
  order: ['set order', 'set'],
  weight: ['weight', 'weight (kg)', 'weight (kgs)', 'weight (lb)', 'weight (lbs)'],
  unit: ['weight unit'],
  reps: ['reps'],
  seconds: ['seconds', 'duration (s)'],
  rpe: ['rpe'],
  notes: ['exercise notes', 'notes'],
  workoutNotes: ['workout notes'],
};

function strong(rows: string[][], names: string[], unit: Unit): ParsedFile {
  const tags: Record<string, SetTag> = { w: 'warmup', d: 'drop', f: 'failure' };
  const at = Object.fromEntries(
    Object.entries(strongColumns).map(([field, called]) => [
      field,
      called.map((name) => names.indexOf(name)).find((i) => i >= 0) ?? -1,
    ]),
  ) as Record<keyof typeof strongColumns, number>;
  const read = (row: string[], field: keyof typeof strongColumns) => row[at[field]]?.trim() ?? '';
  const named = /\((kg|lb)s?\)/.exec(names[at.weight] ?? '')?.[1] as Unit | undefined;
  const unitOf = (row: string[]): Unit | null => (/^lb/i.test(read(row, 'unit')) ? 'lb' : read(row, 'unit') ? 'kg' : (named ?? null));

  const workouts = group(rows, (row) => {
    const get = (field: keyof typeof strongColumns) => read(row, field);
    const started = parseDate(get('date'));
    if (started == null || !get('exercise')) return null;
    // A set's order is a number, or W/D/F for a tagged one. "Rest Timer" and "Note" rows aren't sets.
    const order = get('order').toLowerCase();
    const isSet = /^\d+$/.test(order) || order in tags;
    const weight = number(get('weight'));
    const set: ImportedSet = {
      tag: tags[order] ?? 'normal',
      weight_kg: weight == null ? null : fromDisplayWeight(weight, unitOf(row) ?? unit),
      reps: whole(get('reps')),
      seconds: whole(get('seconds')),
      rpe: number(get('rpe')),
    };
    return {
      workoutKey: `${get('workout')}\u0000${get('date')}`,
      workout: {
        name: get('workout') || 'Workout',
        notes: get('workoutNotes'),
        started_at: started,
        ended_at: started + parseStrongDuration(get('length')) * 1000,
      },
      exercise: { name: get('exercise'), notes: get('notes'), superset: get('superset') || null },
      set: isSet && hasValue(set) ? set : null,
    };
  });
  // Asked for only when a weight in the file doesn't say.
  const unitKnown = rows.every((row) => !number(read(row, 'weight')) || unitOf(row) !== null);
  return { source: 'Strong', unitKnown, workouts };
}

/** The kind an unknown exercise most likely is, judging by what its sets record. */
export function inferKind(sets: ImportedSet[]): ExerciseKind {
  if (sets.some((s) => (s.weight_kg ?? 0) > 0) && sets.some((s) => (s.reps ?? 0) > 0)) return 'weight_reps';
  if (sets.some((s) => (s.reps ?? 0) > 0)) return 'bodyweight_reps';
  return 'duration';
}

/** "28 Jun 2024, 18:05", the way Hevy writes dates. */
function hevyDate(ms: number): string {
  const d = new Date(ms);
  const month = months[d.getMonth()];
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${month[0].toUpperCase()}${month.slice(1)} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const exportTags: Record<SetTag, string> = { normal: 'normal', warmup: 'warmup', drop: 'dropset', failure: 'failure' };

/** Workouts as a CSV in Hevy's layout, weights in kg as they're stored, so other apps can read it, and this one just as it was. */
export function toHevyCsv(workouts: ImportedWorkout[]): string {
  const header = [
    'title',
    'start_time',
    'end_time',
    'description',
    'exercise_title',
    'superset_id',
    'exercise_notes',
    'set_index',
    'set_type',
    'weight_kg',
    'reps',
    'distance_km',
    'duration_seconds',
    'rpe',
  ];
  const lines = [header.join(',')];
  for (const w of workouts) {
    const supersets = new Map<string, number>();
    for (const e of w.exercises) {
      if (e.superset && !supersets.has(e.superset)) supersets.set(e.superset, supersets.size);
      e.sets.forEach((s, i) => {
        lines.push(
          [
            w.name,
            hevyDate(w.started_at),
            hevyDate(w.ended_at),
            w.notes,
            e.name,
            e.superset ? supersets.get(e.superset)! : null,
            e.notes,
            i,
            exportTags[s.tag],
            s.weight_kg,
            s.reps,
            null,
            s.seconds,
            s.rpe,
          ]
            .map(csvField)
            .join(','),
        );
      });
    }
  }
  return lines.join('\n') + '\n';
}
