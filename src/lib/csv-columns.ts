import type { SetTag, Unit } from '@/db/types';

import { parseCsv } from './csv';
import { fromDisplayWeight } from './units';
import {
  group,
  hasValue,
  months,
  number,
  parseDate,
  parseWorkoutCsv,
  whole,
  type ImportedSet,
  type ImportedWorkout,
  type ParsedFile,
} from './workout-csv';

export type Field =
  | 'date'
  | 'workout'
  | 'exercise'
  | 'weight'
  | 'unit'
  | 'reps'
  | 'seconds'
  | 'sets'
  | 'rpe'
  | 'tag'
  | 'notes'
  /** How long the whole workout took. Only known layouts use it: a guess could put it on every set. */
  | 'length';

/** Which column holds each field, by index. */
export type ColumnMap = Partial<Record<Field, number>>;

export type DateOrder = 'dmy' | 'mdy';

/** Exact names first, then a looser pass, so "Exercise Weight" isn't taken for the exercise. */
const exact: Record<Field, string[]> = {
  date: ['date', 'day', 'when', 'workout date', 'date time', 'datetime', 'timestamp', 'start time', 'started', 'start'],
  exercise: ['exercise', 'exercise name', 'exercise title', 'movement', 'lift', 'name'],
  weight: ['weight', 'load', 'kg', 'kgs', 'lb', 'lbs', 'kilos', 'pounds', 'weight kg', 'weight kgs', 'weight lb', 'weight lbs'],
  reps: ['reps', 'rep', 'repetitions', 'times', 'count'],
  seconds: ['time', 'duration', 'seconds', 'secs', 'duration seconds', 'duration s', 'hold'],
  sets: ['sets', 'set count', 'number of sets', 'total sets'],
  rpe: ['rpe'],
  unit: ['unit', 'units', 'weight unit', 'weight units'],
  tag: ['set type', 'type', 'iswarmup', 'is warmup', 'warmup', 'warm up'],
  workout: ['workout', 'workout name', 'routine', 'session', 'title', 'program', 'plan'],
  notes: ['notes', 'note', 'comment', 'comments'],
  length: [],
};

const loose: Partial<Record<Field, RegExp>> = {
  date: /\bdate\b|\btime ?stamp\b/,
  exercise: /\bexercise\b|\bmovement\b/,
  weight: /\bweight\b|\bload\b/,
  reps: /\breps?\b/,
  seconds: /\bduration\b|\bseconds?\b/,
  rpe: /\brpe\b/,
  workout: /\bworkout\b|\broutine\b/,
  notes: /\bnotes?\b|\bcomments?\b/,
};

const headerKey = (header: string) =>
  header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function guessColumns(header: string[]): ColumnMap {
  const keys = header.map(headerKey);
  const map: ColumnMap = {};
  const taken = new Set<number>();
  const assign = (field: Field, index: number) => {
    if (index < 0 || taken.has(index) || map[field] != null) return;
    map[field] = index;
    taken.add(index);
  };
  for (const field of Object.keys(exact) as Field[]) {
    assign(field, keys.findIndex((k, i) => !taken.has(i) && exact[field].includes(k)));
  }
  for (const field of Object.keys(loose) as Field[]) {
    assign(field, keys.findIndex((k, i) => !taken.has(i) && loose[field]!.test(k)));
  }
  return map;
}

/** A date, an exercise, and something measured. */
export function canParse(map: ColumnMap): boolean {
  return map.date != null && map.exercise != null && (map.weight != null || map.reps != null || map.seconds != null);
}

/** The unit a column's own name gives away, as in "Weight (kgs)". */
export function unitOfHeader(header: string): Unit | null {
  const key = headerKey(header);
  if (/\b(lbs?|pounds?)\b/.test(key)) return 'lb';
  if (/\b(kgs?|kilos?|kilograms?)\b/.test(key)) return 'kg';
  return null;
}

const slashDate = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/;

/** The order slash dates are in, if any value proves it. Null when every one could be either. */
export function dateOrderOf(values: string[]): DateOrder | null {
  let sawSlash = false;
  for (const value of values) {
    const m = slashDate.exec(value.trim());
    if (!m) continue;
    sawSlash = true;
    if (+m[1] > 12) return 'dmy';
    if (+m[2] > 12) return 'mdy';
  }
  return sawSlash ? null : 'dmy';
}

const noon = (y: number, month: number, day: number, clock: string) => {
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/.exec(clock);
  let hour = t ? +t[1] : 12;
  if (t?.[4]?.toLowerCase() === 'pm' && hour < 12) hour += 12;
  if (t?.[4]?.toLowerCase() === 'am' && hour === 12) hour = 0;
  const date = new Date(y, month - 1, day, hour, t ? +t[2] : 0, t ? +(t[3] ?? 0) : 0);
  return date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : null;
};

/** `parseDate`'s formats plus date-only ones, which land at noon so no time zone can move their day. */
export function parseAnyDate(text: string, order: DateOrder): number | null {
  const t = text.trim();
  // A date with its own zone is an exact moment: "2023-10-24 18:24:59 +0000".
  const zoned = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})$/.exec(t);
  if (zoned) {
    const zone = zoned[3] === 'Z' ? 'Z' : `${zoned[3].slice(0, 3)}:${zoned[3].slice(-2)}`;
    const ms = Date.parse(`${zoned[1]}T${zoned[2]}${zone}`);
    if (!Number.isNaN(ms)) return ms;
  }
  const known = parseDate(t);
  if (known != null) return known;

  let m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/.exec(t);
  if (m) return noon(+m[1], +m[2], +m[3], t.slice(m[0].length));

  m = slashDate.exec(t);
  if (m) {
    const [day, month] = order === 'dmy' ? [+m[1], +m[2]] : [+m[2], +m[1]];
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return noon(year, month, day, t.slice(m[0].length));
  }

  m = /^(?:(\d{1,2}) )?([A-Za-z]{3})[a-z]* (?:(\d{1,2}),? )?(\d{4})$/.exec(t);
  if (m && (m[1] ?? m[3])) {
    const month = months.indexOf(m[2].toLowerCase());
    if (month >= 0) return noon(+m[4], month + 1, +(m[1] ?? m[3]), '');
  }
  return null;
}

/** "90", "1:30", "1:02:03" or "1h 5m", in seconds. Null when empty or unreadable. */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(+t);
  if (/^\d+(:\d{1,2}){1,2}$/.test(t)) return t.split(':').reduce((total, part) => total * 60 + +part, 0);
  const parts = [...t.matchAll(/(\d+)\s*([hms])/gi)];
  if (parts.length === 0) return null;
  return parts.reduce((total, [, n, u]) => total + +n * { h: 3600, m: 60, s: 1 }[u.toLowerCase() as 'h' | 'm' | 's'], 0);
}

const tagOf = (text: string): SetTag => {
  const t = text.trim().toLowerCase();
  if (/warm|^w$|^true$|^1$/.test(t)) return 'warmup';
  if (/drop|^d$/.test(t)) return 'drop';
  if (/fail|^f$/.test(t)) return 'failure';
  return 'normal';
};

const unitOfValue = (text: string, fallback: Unit): Unit => {
  const t = text.trim().toLowerCase();
  if (/^(lb|lbs|pounds?)$/.test(t)) return 'lb';
  if (/^(kg|kgs|kilos?|kilograms?)$/.test(t)) return 'kg';
  return fallback;
};

const dayOf = (ms: number) => new Date(ms).toDateString();

export type MappedOptions = { unit: Unit; dateOrder: DateOrder };

export type MappedResult = {
  workouts: ImportedWorkout[];
  /** Rows with no readable date, no exercise, or nothing measured. */
  skippedRows: number;
};

/**
 * Reads rows through a column map: one row per set, or per group of sets with a Sets column.
 * Rows on the same day with the same workout name are one workout.
 */
export function parseMapped(rows: string[][], map: ColumnMap, options: MappedOptions): MappedResult {
  const cell = (row: string[], field: Field) => (map[field] == null ? '' : (row[map[field]]?.trim() ?? ''));

  const setOf = (row: string[]): ImportedSet => {
    const weight = number(cell(row, 'weight'));
    return {
      tag: tagOf(cell(row, 'tag')),
      weight_kg:
        weight == null ? null : fromDisplayWeight(weight, unitOfValue(cell(row, 'unit'), options.unit)),
      reps: whole(cell(row, 'reps')),
      seconds: parseDuration(cell(row, 'seconds')),
      rpe: number(cell(row, 'rpe')),
    };
  };

  let skippedRows = 0;
  const usable: { row: string[]; at: number; key: string }[] = [];
  const latest = new Map<string, number>();
  for (const row of rows) {
    const at = parseAnyDate(cell(row, 'date'), options.dateOrder);
    if (at == null || !cell(row, 'exercise') || !hasValue(setOf(row))) {
      skippedRows++;
      continue;
    }
    const key = `${cell(row, 'workout')}\u0000${dayOf(at)}`;
    const length = parseDuration(cell(row, 'length')) ?? 0;
    latest.set(key, Math.max(latest.get(key) ?? at, at + length * 1000));
    const copies = Math.min(Math.max(number(cell(row, 'sets')) ?? 1, 1), 20);
    for (let i = 0; i < copies; i++) usable.push({ row, at, key });
  }

  const byRow = new Map(usable.map((u) => [u.row, u]));
  const workouts = group(
    usable.map((u) => u.row),
    (row) => {
      const { at, key } = byRow.get(row)!;
      return {
        workoutKey: key,
        workout: {
          name: cell(row, 'workout') || 'Workout',
          notes: '',
          started_at: at,
          ended_at: latest.get(key)!,
        },
        exercise: { name: cell(row, 'exercise'), notes: cell(row, 'notes'), superset: null },
        set: setOf(row),
      };
    },
  );
  return { workouts, skippedRows };
}

type Known = {
  source: string;
  /** Columns by header name, for layouts where guessing would go wrong. */
  columns?: Partial<Record<Field, string>>;
};

/** Apps whose exports are one row per set, told apart by their headers. */
function knownLayout(keys: string[]): Known | null {
  const has = (key: string) => keys.includes(key);
  if (has('title') && has('set type') && has('rir rpe')) {
    return {
      source: 'Lyfta',
      columns: {
        workout: 'title',
        date: 'date',
        length: 'duration',
        exercise: 'exercise',
        notes: 'exercise note',
        weight: 'weight',
        reps: 'reps',
        seconds: 'time',
        tag: 'set type',
      },
    };
  }
  if (has('para6') && has('routine')) {
    return {
      source: 'GymRun',
      columns: {
        workout: 'routine',
        date: 'date',
        exercise: 'exercise',
        weight: 'weight',
        reps: 'reps',
        seconds: 'duration',
        notes: 'note',
      },
    };
  }
  if (has('iswarmup')) return { source: 'Fitbod' };
  if (has('category') && has('exercise') && keys.some((k) => k.startsWith('weight'))) return { source: 'FitNotes' };
  return null;
}

/** StrongLifts writes one row per exercise with its sets across, so they're turned into one row per set. */
function stronglifts(header: string[], rows: string[][]) {
  const keys = header.map(headerKey);
  const at = (key: string) => keys.indexOf(key);
  const weights = header.flatMap((h, i) => {
    const n = /^set (\d+) (kg|lb)$/.exec(keys[i])?.[1];
    return n ? [{ n, weight: i, reps: at(`set ${n} reps`) }] : [];
  });
  const flat: string[][] = [];
  let skipped = 0;
  for (const row of rows) {
    const day = row[0]?.trim() ?? '';
    const sets = weights.filter((s) => (number(row[s.reps]) ?? 0) > 0);
    if (sets.length === 0) skipped++;
    for (const s of sets) {
      flat.push([
        `${day} ${row[at('start time h mm')] ?? ''}`.trim(),
        row[at('workout name')] ?? '',
        row[at('exercise')] ?? '',
        row[s.weight] ?? '',
        row[s.reps] ?? '',
        row[at('notes')] ?? '',
        `${day} ${row[at('end time h mm')] ?? ''}`.trim(),
      ]);
    }
  }
  return { flat, skipped };
}

export type Parsed = {
  type: 'parsed';
  file: ParsedFile;
  /** The file read again with a different unit, when it doesn't name its own. */
  parse: (unit: Unit) => ParsedFile;
};

export type ReadResult =
  | Parsed
  /** A CSV we don't know: its columns need matching. */
  | { type: 'columns'; header: string[]; rows: string[][]; map: ColumnMap }
  /** A format that isn't a table of columns, from an app we can name. */
  | { type: 'unsupported'; app: string }
  | { type: 'empty' };

const parsedResult = (parse: (unit: Unit) => ParsedFile | null, unit: Unit): Parsed | { type: 'empty' } => {
  const file = parse(unit);
  return file && file.workouts.length > 0 ? { type: 'parsed', file, parse: (u) => parse(u) ?? file } : { type: 'empty' };
};

/** What can be done with a file's text. */
export function readWorkoutFile(text: string, unit: Unit): ReadResult {
  if (/^#{3} *EXERCISE LOGS/m.test(text)) return { type: 'unsupported', app: 'JEFIT' };
  if (/^#;/m.test(text)) return { type: 'unsupported', app: 'Alpha Progression' };

  const [header, ...rows] = parseCsv(text);
  if (!header || rows.length === 0) return { type: 'empty' };
  if (parseWorkoutCsv(text, unit)) return parsedResult((u) => parseWorkoutCsv(text, u), unit);

  const keys = header.map(headerKey);
  if (keys[0]?.startsWith('date yyyy') && keys.includes('set 1 reps')) {
    const headerUnit = header.map(unitOfHeader).find((u, i) => u && /^set \d+ /.test(keys[i])) ?? null;
    const { flat, skipped } = stronglifts(header, rows);
    const map: ColumnMap = { date: 0, workout: 1, exercise: 2, weight: 3, reps: 4, notes: 5 };
    return parsedResult((u) => {
      const { workouts, skippedRows } = parseMapped(flat, map, { unit: headerUnit ?? u, dateOrder: 'dmy' });
      // Its end time is a clock time on the same day as the start.
      const ends = new Map<number, number>();
      for (const row of flat) {
        const start = parseAnyDate(row[0], 'dmy');
        const end = parseAnyDate(row[6], 'dmy');
        if (start != null && end != null) ends.set(start, end);
      }
      return {
        source: 'StrongLifts',
        unitKnown: headerUnit != null,
        workouts: workouts.map((w) => ({ ...w, ended_at: Math.max(ends.get(w.started_at) ?? 0, w.ended_at) })),
        skippedRows: skippedRows + skipped,
      };
    }, unit);
  }

  const known = knownLayout(keys);
  if (known) {
    const map: ColumnMap = known.columns
      ? Object.fromEntries(
          Object.entries(known.columns)
            .map(([field, key]) => [field, keys.indexOf(key)] as const)
            .filter(([, index]) => index >= 0),
        )
      : guessColumns(header);
    const headerUnit = map.weight == null ? null : unitOfHeader(header[map.weight]);
    const dates = map.date == null ? [] : rows.map((r) => r[map.date!] ?? '');
    const dateOrder = dateOrderOf(dates) ?? 'dmy';
    return parsedResult((u) => {
      const { workouts, skippedRows } = parseMapped(rows, map, { unit: headerUnit ?? u, dateOrder });
      return {
        source: known.source,
        unitKnown: headerUnit != null || map.unit != null,
        workouts,
        skippedRows,
      };
    }, unit);
  }
  return { type: 'columns', header, rows, map: guessColumns(header) };
}
