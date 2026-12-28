/**
 * What the phone and the server exchange for Wellstead Plus. The phone sends training data only, never a
 * name or email; the server asks Claude and answers with a proposal the phone applies once it's accepted.
 */
import {
  equipments,
  muscles,
  trainingGoals,
  type Equipment,
  type ExerciseKind,
  type Muscle,
  type TrainingGoal,
  type Unit,
} from '../db/enums';
import { aiKinds, type AiKind } from './plus-protocol';

export const experiences = ['beginner', 'intermediate', 'advanced'] as const;
export type Experience = (typeof experiences)[number];

const kinds: readonly ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration'];

/** An exercise a program may use. A program names it by its place in the request's list. */
export type AiExercise = { name: string; muscle: Muscle; equipment: Equipment; kind: ExerciseKind };

export type ProgramRequest = {
  goal: TrainingGoal;
  /** Training days a week. */
  days: number;
  experience: Experience;
  /** Those the person has the equipment for. */
  exercises: AiExercise[];
};

export type ProgramExercise = {
  /** Its place in the request's `exercises`. */
  exercise: number;
  sets: number;
  /** Null for a timed exercise. */
  reps: number | null;
  /** Null unless it's timed. */
  seconds: number | null;
  rest_seconds: number;
};

export type ProgramWorkout = { name: string; exercises: ProgramExercise[] };

export type Program = {
  name: string;
  workouts: ProgramWorkout[];
  /** Which workout each training day is, by its place in `workouts`; 0 is Sunday. */
  week: { weekday: number; workout: number }[];
};

export const MIN_DAYS = 2;
export const MAX_DAYS = 6;
export const MAX_EXERCISES = 500;

/** The most of an exercise's or a template's name that's sent. */
export const MAX_NAME = 100;

/** The most the server reads of an AI request: a long program pasted and a library of exercises, in any script. */
export const AI_BYTES = 128 * 1024;

export const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;
export const isWhole = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);

export function isAiExercise(v: unknown): v is AiExercise {
  return (
    isObject(v) &&
    isText(v.name, MAX_NAME) &&
    oneOf(muscles, v.muscle) &&
    oneOf(equipments, v.equipment) &&
    oneOf(kinds, v.kind)
  );
}

/** Whether the server takes `body` as a program request. The phone sends nothing else. */
export function isProgramRequest(body: unknown): body is ProgramRequest {
  return (
    isObject(body) &&
    oneOf(trainingGoals, body.goal) &&
    isWhole(body.days, MIN_DAYS, MAX_DAYS) &&
    oneOf(experiences, body.experience) &&
    Array.isArray(body.exercises) &&
    body.exercises.length > 0 &&
    body.exercises.length <= MAX_EXERCISES &&
    body.exercises.every(isAiExercise)
  );
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/**
 * `value` as a program for `request`, its numbers kept within sense; null when it can't be one: an
 * exercise not in the list, a day planned twice, or other than the days asked for.
 */
export function checkProgram(value: unknown, request: ProgramRequest): Program | null {
  if (!isObject(value) || !isText(value.name, 60) || !Array.isArray(value.workouts) || !Array.isArray(value.week)) {
    return null;
  }
  if (value.workouts.length === 0 || value.workouts.length > request.days) return null;

  const workouts: ProgramWorkout[] = [];
  for (const w of value.workouts) {
    if (!isObject(w) || !isText(w.name, 40) || !Array.isArray(w.exercises)) return null;
    if (w.exercises.length === 0 || w.exercises.length > 12) return null;
    const exercises: ProgramExercise[] = [];
    for (const e of w.exercises) {
      if (!isObject(e) || !isWhole(e.exercise, 0, request.exercises.length - 1)) return null;
      if (typeof e.sets !== 'number' || typeof e.rest_seconds !== 'number') return null;
      const timed = request.exercises[e.exercise].kind === 'duration';
      const amount = timed ? e.seconds : e.reps;
      if (typeof amount !== 'number' || !(amount > 0)) return null;
      exercises.push({
        exercise: e.exercise,
        sets: clamp(e.sets, 1, 10),
        reps: timed ? null : clamp(amount, 1, 100),
        seconds: timed ? clamp(amount, 5, 3600) : null,
        rest_seconds: clamp(e.rest_seconds / 15, 0, 40) * 15,
      });
    }
    workouts.push({ name: w.name.trim(), exercises });
  }

  const week: Program['week'] = [];
  for (const d of value.week) {
    if (!isObject(d) || !isWhole(d.weekday, 0, 6) || !isWhole(d.workout, 0, workouts.length - 1)) return null;
    if (week.some((planned) => planned.weekday === d.weekday)) return null;
    week.push({ weekday: d.weekday, workout: d.workout });
  }
  if (week.length !== request.days) return null;
  // A workout no day is for would be written for nothing.
  if (workouts.some((_, i) => !week.some((d) => d.workout === i))) return null;
  week.sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7));

  return { name: value.name.trim(), workouts, week };
}

// Weekly Review. The phone works out the week's facts; Claude picks a few changes to the plan from them.

export const mainMuscles = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'] as const satisfies Muscle[];
export type MainMuscle = (typeof mainMuscles)[number];

/** Weekly working sets each main muscle should get, by goal; the prompt for a program says the same. */
export const setRange: Record<TrainingGoal, [number, number]> = {
  muscle: [10, 14],
  strength: [6, 10],
  lean: [6, 10],
  fitness: [4, 8],
};

export type ReviewMuscle = {
  muscle: MainMuscle;
  /** Working sets done in the week, helper work counting half; one decimal. */
  done: number;
  /** What the weekly schedule plans, the same way; null without a schedule. */
  planned: number | null;
};

/** A lift that hasn't beaten its best in its last three sessions. */
export type ReviewStall = {
  exercise: number;
  /** Each session's best estimated one-rep max, oldest first, in `unit`, rounded to a whole number. */
  bests: number[];
};

export type ReviewTemplate = {
  name: string;
  exercises: { exercise: number; sets: number; reps: number | null }[];
};

export type ReviewRequest = {
  goal: TrainingGoal;
  unit: 'kg' | 'lb';
  muscles: ReviewMuscle[];
  stalls: ReviewStall[];
  /** Planned weekdays not trained on in either of the last two weeks; 0 is Sunday. */
  missed: number[];
  /** The templates the schedule plans. */
  templates: ReviewTemplate[];
  schedule: { weekday: number; template: number }[];
  /** Exercises a change may name: those in `templates`, then others a stalled lift could become or a short muscle could add. */
  exercises: AiExercise[];
};

export const changeKinds = ['add_sets', 'remove_sets', 'swap', 'add_exercise', 'move_day'] as const;
export type ChangeKind = (typeof changeKinds)[number];

export type ReviewChange =
  | { kind: 'add_sets' | 'remove_sets'; template: number; exercise: number; sets: number; reason: string }
  | { kind: 'swap'; template: number; exercise: number; to: number; reason: string }
  | { kind: 'add_exercise'; template: number; exercise: number; sets: number; reps: number; reason: string }
  | { kind: 'move_day'; from: number; to: number; reason: string };

export type Review = { changes: ReviewChange[] };

export const MAX_CHANGES = 3;
/** The most a week's facts hold: templates, exercises in each, and a stalled lift's sessions, the latest. */
export const MAX_TEMPLATES = 7;
export const MAX_TEMPLATE_EXERCISES = 30;
export const MAX_BESTS = 60;
/** A template exercise's sets never go past this, or under one. */
const MOST_SETS = 8;
/** An exercise added for a short muscle starts with at most this many sets. */
const MOST_NEW_SETS = 4;

const isNumberList = (v: unknown, max: number) =>
  Array.isArray(v) && v.length <= max && v.every((n) => typeof n === 'number' && Number.isFinite(n));

/** Whether the server takes `body` as a review request. */
export function isReviewRequest(body: unknown): body is ReviewRequest {
  if (!isObject(body) || !oneOf(trainingGoals, body.goal) || !oneOf(['kg', 'lb'], body.unit)) return false;
  if (!Array.isArray(body.exercises) || body.exercises.length > MAX_EXERCISES || !body.exercises.every(isAiExercise)) {
    return false;
  }
  const count = body.exercises.length;
  const isExercise = (v: unknown) => isWhole(v, 0, count - 1);
  const templates = body.templates;
  return (
    Array.isArray(body.muscles) &&
    body.muscles.every(
      (m) =>
        isObject(m) &&
        oneOf(mainMuscles, m.muscle) &&
        typeof m.done === 'number' &&
        (m.planned === null || typeof m.planned === 'number'),
    ) &&
    Array.isArray(body.stalls) &&
    body.stalls.every((s) => isObject(s) && isExercise(s.exercise) && isNumberList(s.bests, MAX_BESTS)) &&
    Array.isArray(body.missed) &&
    body.missed.every((d) => isWhole(d, 0, 6)) &&
    Array.isArray(templates) &&
    templates.length <= MAX_TEMPLATES &&
    templates.every(
      (t) =>
        isObject(t) &&
        isText(t.name, MAX_NAME) &&
        Array.isArray(t.exercises) &&
        t.exercises.length <= MAX_TEMPLATE_EXERCISES &&
        t.exercises.every(
          (e) =>
            isObject(e) &&
            isExercise(e.exercise) &&
            isWhole(e.sets, 0, 50) &&
            (e.reps === null || isWhole(e.reps, 0, 1000)),
        ),
    ) &&
    Array.isArray(body.schedule) &&
    body.schedule.every((d) => isObject(d) && isWhole(d.weekday, 0, 6) && isWhole(d.template, 0, templates.length - 1))
  );
}

/** Every number the facts hold, so a reason can quote only those. */
export function reviewNumbers(request: ReviewRequest): Set<number> {
  const numbers = new Set<number>();
  for (const m of request.muscles) {
    numbers.add(m.done);
    if (m.planned !== null) numbers.add(m.planned);
  }
  for (const n of setRange[request.goal]) numbers.add(n);
  for (const s of request.stalls) {
    s.bests.forEach((n) => numbers.add(n));
    numbers.add(s.bests.length);
  }
  for (const t of request.templates) {
    for (const e of t.exercises) {
      numbers.add(e.sets);
      if (e.reps !== null) numbers.add(e.reps);
    }
  }
  return numbers;
}

/** The numbers written in `text`, as "1,250" and "12.5" are read. */
const numbersIn = (text: string) =>
  (text.replace(/\be?1RM\b/gi, '').match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, '')));

/**
 * `value` as a review of `request`: the changes that make sense, at most three, each touching a different
 * exercise or day. A change is left out when it names what isn't there, would take sets past sense, swaps
 * to another muscle, or gives a reason quoting a number the facts don't hold. Null when `value` isn't a
 * review at all, or none of the changes it makes is left: that's not the same as having none to make.
 */
export function checkReview(value: unknown, request: ReviewRequest): Review | null {
  if (!isObject(value) || !Array.isArray(value.changes)) return null;
  const known = reviewNumbers(request);
  const scheduled = new Map(request.schedule.map((d) => [d.weekday, d.template]));
  const touched = new Set<string>();
  const changes: ReviewChange[] = [];

  for (const c of value.changes) {
    if (changes.length === MAX_CHANGES) break;
    if (!isObject(c) || !oneOf(changeKinds, c.kind) || !isText(c.reason, 200)) continue;
    const reason = c.reason.trim();
    const own = [c.sets, c.reps, c.from, c.to].filter((n): n is number => typeof n === 'number');
    if (!numbersIn(reason).every((n) => known.has(n) || own.includes(n))) continue;

    if (c.kind === 'move_day') {
      if (!isWhole(c.from, 0, 6) || !isWhole(c.to, 0, 6)) continue;
      if (!scheduled.has(c.from) || scheduled.has(c.to)) continue;
      if (touched.has(`day ${c.from}`) || touched.has(`day ${c.to}`)) continue;
      touched.add(`day ${c.from}`);
      touched.add(`day ${c.to}`);
      changes.push({ kind: 'move_day', from: c.from, to: c.to, reason });
      continue;
    }

    if (!isWhole(c.template, 0, request.templates.length - 1)) continue;
    const template = request.templates[c.template];

    if (c.kind === 'add_exercise') {
      // Only for a main muscle short in what was done and what's planned, with an exercise not already there.
      if (!isWhole(c.exercise, 0, request.exercises.length - 1)) continue;
      if (template.exercises.some((e) => e.exercise === c.exercise)) continue;
      const added = request.exercises[c.exercise];
      const [low] = setRange[request.goal];
      const muscle = request.muscles.find((m) => m.muscle === added.muscle);
      if (!muscle || !(muscle.done < low && (muscle.planned === null || muscle.planned < low))) continue;
      if (added.kind === 'duration' || !isWhole(c.sets, 1, MOST_NEW_SETS) || !isWhole(c.reps, 1, 30)) continue;
      const key = `${c.template} ${c.exercise}`;
      if (touched.has(key)) continue;
      touched.add(key);
      changes.push({
        kind: 'add_exercise',
        template: c.template,
        exercise: c.exercise,
        sets: c.sets,
        reps: c.reps,
        reason,
      });
      continue;
    }

    const entry = template.exercises.find((e) => e.exercise === c.exercise);
    if (!entry || typeof c.exercise !== 'number') continue;
    const key = `${c.template} ${c.exercise}`;
    if (touched.has(key)) continue;

    if (c.kind === 'swap') {
      if (!isWhole(c.to, 0, request.exercises.length - 1) || c.to === c.exercise) continue;
      if (template.exercises.some((e) => e.exercise === c.to)) continue;
      const from = request.exercises[c.exercise];
      const to = request.exercises[c.to];
      if (from.muscle !== to.muscle || (from.kind === 'duration') !== (to.kind === 'duration')) continue;
      touched.add(key);
      changes.push({ kind: 'swap', template: c.template, exercise: c.exercise, to: c.to, reason });
      continue;
    }

    if (!isWhole(c.sets, 1, 2)) continue;
    const after = entry.sets + (c.kind === 'add_sets' ? c.sets : -c.sets);
    if (after < 1 || after > MOST_SETS) continue;
    touched.add(key);
    changes.push({ kind: c.kind, template: c.template, exercise: c.exercise, sets: c.sets, reason });
  }
  return changes.length === 0 && value.changes.length > 0 ? null : { changes };
}

// Paste a Program. Claude copies a program someone pasted into the app's form, matching each exercise to their
// library; it never designs one.

/** The most of a pasted program that's sent. */
export const MAX_PASTE = 8000;
/** The most workouts a pasted program keeps: one a day. */
export const MAX_PASTED_WORKOUTS = 7;

export type PasteRequest = {
  text: string;
  /** The unit a weight written without one is in. */
  unit: Unit;
  /** The whole library, for matching. */
  exercises: AiExercise[];
};

export const pastedTags = ['warmup', 'normal', 'drop', 'failure'] as const;

export type PastedSet = {
  tag: (typeof pastedTags)[number];
  /** The low end of a range; null for a timed set or one with no reps written. */
  reps: number | null;
  /** The top of a rep range, when there was one. */
  reps_high: number | null;
  seconds: number | null;
  /** A weight as written, already in kg. */
  weight_kg: number | null;
  /** A load written as a percentage of a max, which has no weight. */
  percent: number | null;
};

export type PastedExercise = {
  /** The exercise's name as it was pasted. */
  line: string;
  /** Its place in the request's `exercises`, or null when none is that exercise. */
  exercise: number | null;
  /** Each set in order, warm-ups first. */
  sets: PastedSet[];
  rest_seconds: number | null;
  /** Exercises next to each other with the same group are done as a superset. */
  superset: string | null;
  /** RPE, tempo and cues as written, for the exercise's note. */
  note: string | null;
  /** What Claude had to guess, in a few words. */
  doubt: string | null;
};

export type PastedWorkout = { name: string; exercises: PastedExercise[] };

export type PastedProgram = {
  name: string;
  workouts: PastedWorkout[];
  /** Only when the text names each workout's weekday; 0 is Sunday. */
  week: { weekday: number; workout: number }[];
  /** There were more workouts than it keeps: these are the first. */
  more?: true;
};

/** Whether the server takes `body` as a pasted program. */
export function isPasteRequest(body: unknown): body is PasteRequest {
  return (
    isObject(body) &&
    isText(body.text, MAX_PASTE) &&
    (body.unit === 'kg' || body.unit === 'lb') &&
    Array.isArray(body.exercises) &&
    body.exercises.length > 0 &&
    body.exercises.length <= MAX_EXERCISES &&
    body.exercises.every(isAiExercise)
  );
}

const LB = 0.45359237;
export const orNull = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.min(max, Math.round(v)) : null;
const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** A set as Claude wrote it (`weight` in `unit`) or as the server sent it on (`weight_kg`), checked. */
function checkPastedSet(v: unknown, unit: Unit): PastedSet | null {
  if (!isObject(v)) return null;
  const reps = orNull(v.reps, 1, 100);
  const high = orNull(v.reps_high, 1, 100);
  const kg = typeof v.weight_kg === 'number';
  const written = kg ? v.weight_kg : v.weight;
  const weight = typeof written === 'number' && written > 0 && written < 1000 ? written : null;
  const from = kg ? 'kg' : v.unit === 'kg' || v.unit === 'lb' ? v.unit : unit;
  return {
    tag: oneOf(pastedTags, v.tag) ? v.tag : 'normal',
    reps,
    reps_high: reps != null && high != null && high > reps ? high : null,
    seconds: orNull(v.seconds, 5, 3600),
    weight_kg: weight == null ? null : Math.round((from === 'lb' ? weight * LB : weight) * 100) / 100,
    percent: orNull(v.percent, 1, 120),
  };
}

/**
 * Claude's answer as a pasted program, its numbers kept within sense; null when it can't be one. A program with
 * no workouts means the text wasn't one. Weights come back in the unit written, or the request's, and leave in kg.
 */
export function checkPasted(value: unknown, request: Pick<PasteRequest, 'unit' | 'exercises'>): PastedProgram | null {
  return checkCopied(value, request, {
    workout: (workout) => workout,
    exercise: (exercise) => exercise,
  });
}

const blankSet: PastedSet = { tag: 'normal', reps: null, reps_high: null, seconds: null, weight_kg: null, percent: null };

/** `checkPasted`, each exercise and workout then finished from what was written of it. */
export function checkCopied<E extends PastedExercise, W extends { exercises: E[] }>(
  value: unknown,
  request: Pick<PasteRequest, 'unit' | 'exercises'>,
  finish: {
    workout: (workout: { name: string; exercises: E[] }, written: Record<string, unknown>) => W;
    exercise: (exercise: PastedExercise, written: Record<string, unknown>) => E;
  },
): (Omit<PastedProgram, 'workouts'> & { workouts: W[] }) | null {
  if (!isObject(value) || !isText(value.name, 200) || !Array.isArray(value.workouts) || !Array.isArray(value.week)) {
    return null;
  }
  const workouts: W[] = [];
  /** Where each of those written is among those kept: one with nothing to log is left out. */
  const places = new Map<unknown, number>();
  let more = value.more === true;
  for (const [at, w] of value.workouts.entries()) {
    if (!isObject(w) || !Array.isArray(w.exercises)) return null;
    if (w.exercises.length === 0) continue;
    if (workouts.length === MAX_PASTED_WORKOUTS) {
      more = true;
      break;
    }
    const exercises: E[] = [];
    for (const e of w.exercises.slice(0, 20)) {
      if (!isObject(e) || !Array.isArray(e.sets)) return null;
      const line = words(e.line, 80);
      const exercise =
        e.exercise === null ? null : isWhole(e.exercise, 0, request.exercises.length - 1) ? e.exercise : undefined;
      if (!line || exercise === undefined) return null;
      // Claude writes groups of sets alike, each with its `count`; they leave as one entry a set.
      const sets: PastedSet[] = [];
      for (const group of e.sets) {
        const checked = checkPastedSet(group, request.unit);
        if (!checked) return null;
        const count = isObject(group) && 'count' in group ? (orNull(group.count, 1, 12) ?? 1) : 1;
        for (let n = 0; n < count && sets.length < 12; n++) sets.push({ ...checked });
      }
      // One named with no sets written is still an exercise: a set to fill in.
      if (sets.length === 0) sets.push({ ...blankSet });
      exercises.push(
        finish.exercise(
          {
            line,
            exercise,
            sets,
            rest_seconds: typeof e.rest_seconds === 'number' ? (orNull(e.rest_seconds / 15, 0, 40) ?? 0) * 15 : null,
            superset: words(e.superset, 8),
            note: words(e.note, 200),
            doubt: words(e.doubt, 60),
          },
          e,
        ),
      );
    }
    // A superset of one is just an exercise.
    for (const [i, e] of exercises.entries()) {
      const joined = (j: number) => e.superset != null && exercises[j]?.superset === e.superset;
      if (!joined(i - 1) && !joined(i + 1)) e.superset = null;
    }
    places.set(at, workouts.length);
    workouts.push(finish.workout({ name: words(w.name, 40) ?? `Workout ${workouts.length + 1}`, exercises }, w));
  }
  const week: PastedProgram['week'] = [];
  for (const d of value.week) {
    const workout = isObject(d) ? places.get(d.workout) : undefined;
    if (!isObject(d) || !isWhole(d.weekday, 0, 6) || workout === undefined) continue;
    if (!week.some((planned) => planned.weekday === d.weekday)) week.push({ weekday: d.weekday, workout });
  }
  return { name: value.name.trim().slice(0, 60), workouts, week, ...(more && { more }) };
}

/** Why someone reports an answer from Claude. */
export const reportReasons = ['offensive', 'unsafe', 'other'] as const;
export type ReportReason = (typeof reportReasons)[number];

/** An answer from Claude reported from the app: its kind, why, and the answer as the app showed it, names and all. */
export type ReportRequest = { kind: AiKind; reason: ReportReason; answer: object };

/** Whether the server takes `body` as a report. The answer is kept as it comes, for a person to read. */
export function isReportRequest(body: unknown): body is ReportRequest {
  return (
    isObject(body) &&
    oneOf(aiKinds, body.kind) &&
    oneOf(reportReasons, body.reason) &&
    typeof body.answer === 'object' &&
    body.answer !== null
  );
}
