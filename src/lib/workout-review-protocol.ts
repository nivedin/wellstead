/**
 * AI Review of one workout: what the phone and the server exchange. The phone works out what happened, set by set and
 * against the times before; Claude says what mattered in a few sentences and what to do next time. Never a name, an
 * email or a note, and heart rate only when it was allowed.
 */
import { trainingGoals, type TrainingGoal, type Unit } from '../db/enums';
import { isAiExercise, isObject, isText, isWhole, oneOf, type AiExercise } from './ai-protocol';

/** A set as it's read: its weight in the exercise's own unit. */
export type ReviewedSet = { weight: number | null; reps: number | null; seconds: number | null };

export type ReviewedExercise = AiExercise & {
  unit: Unit;
  /** What was planned: sets in the template, null outside one; and the rest in seconds, null with rests off. */
  planned: { sets: number | null; rest: number | null };
  /** Done in turn with another exercise, so its rests say nothing. */
  superset: boolean;
  /** Working sets in order, each with about how long was rested before it, in seconds, and the pulse then. */
  sets: (ReviewedSet & { rest: number | null; pulse: number | null })[];
  /** The last times it was done, newest first: how many days ago, and the usual rest between sets. */
  before: { days: number; rest: number | null; sets: ReviewedSet[] }[];
};

export type ReviewedTotals = { minutes: number; sets: number; volume: number };

export type WorkoutReviewRequest = ReviewedTotals & {
  goal: TrainingGoal;
  /** What `volume` is in. */
  unit: Unit;
  name: string;
  /** Workouts ever logged: how much someone will want explained. */
  logged: number;
  exercises: ReviewedExercise[];
  /** The last times this workout was done, newest first. */
  before: (ReviewedTotals & { days: number })[];
  /** Null unless sending it was allowed and a watch measured it. */
  heart: { average: number; highest: number } | null;
  /** Whether there's a template a change can go in. */
  changeable: boolean;
};

/** How far back a review looks. */
export const LOOK_BACK = 8;
export const MAX_REVIEWED = 20;
export const MAX_SETS = 30;
export const MAX_WORKOUT_NAME = 200;
/** The longest workout, in minutes: one left open for days reads as this. */
export const MAX_MINUTES = 10_000;

export const partKinds = ['fact', 'joining', 'next'] as const;
/** A piece of a sentence: what happened, the words between, or what to do next time. */
export type BriefPart = { text: string; kind: (typeof partKinds)[number] };
/** `exercise` is the one it's about, by its place in the request, or null when it's about the whole workout. */
export type BriefSentence = { parts: BriefPart[]; exercise: number | null };

export const workoutChangeKinds = ['rest', 'sets'] as const;
/** For next time: an exercise's rest in seconds, or its number of sets. */
export type WorkoutChange = { kind: (typeof workoutChangeKinds)[number]; exercise: number; to: number };

export type WorkoutReview = { sentences: BriefSentence[]; changes: WorkoutChange[] };

export const MAX_WORKOUT_CHANGES = 3;
/** The most words a brief runs to: past this it no longer reads at a glance. */
const MAX_WORDS = 70;
const LEAST_REST = 15;
const MOST_REST = 600;
const MOST_SETS = 8;

const isAmount = (v: unknown, max: number) => v === null || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max);
const isSet = (v: unknown): boolean =>
  isObject(v) && isAmount(v.weight, 5000) && isAmount(v.reps, 1000) && isAmount(v.seconds, 86_400);
const isUnit = (v: unknown): v is Unit => v === 'kg' || v === 'lb';
const isTotals = (v: Record<string, unknown>) =>
  isWhole(v.minutes, 0, MAX_MINUTES) && isWhole(v.sets, 0, 1000) && isWhole(v.volume, 0, 10_000_000);

function isReviewedExercise(v: unknown): boolean {
  return (
    isObject(v) &&
    isUnit(v.unit) &&
    isObject(v.planned) &&
    (v.planned.sets === null || isWhole(v.planned.sets, 0, 100)) &&
    (v.planned.rest === null || isWhole(v.planned.rest, 0, 3600)) &&
    typeof v.superset === 'boolean' &&
    Array.isArray(v.sets) &&
    v.sets.length > 0 &&
    v.sets.length <= MAX_SETS &&
    v.sets.every((s) => isSet(s) && isAmount(s.rest, 3600) && isAmount(s.pulse, 300)) &&
    Array.isArray(v.before) &&
    v.before.length <= LOOK_BACK &&
    v.before.every(
      (b) =>
        isObject(b) &&
        isWhole(b.days, 0, 100_000) &&
        isAmount(b.rest, 3600) &&
        Array.isArray(b.sets) &&
        b.sets.length <= MAX_SETS &&
        b.sets.every(isSet),
    ) &&
    isAiExercise(v)
  );
}

/** Whether the server takes `body` as a workout to review. */
export function isWorkoutReviewRequest(body: unknown): body is WorkoutReviewRequest {
  return (
    isObject(body) &&
    oneOf(trainingGoals, body.goal) &&
    isUnit(body.unit) &&
    isText(body.name, MAX_WORKOUT_NAME) &&
    isWhole(body.logged, 0, 1_000_000) &&
    isTotals(body) &&
    Array.isArray(body.exercises) &&
    body.exercises.length > 0 &&
    body.exercises.length <= MAX_REVIEWED &&
    body.exercises.every(isReviewedExercise) &&
    Array.isArray(body.before) &&
    body.before.length <= LOOK_BACK &&
    body.before.every((b) => isObject(b) && isWhole(b.days, 0, 100_000) && isTotals(b)) &&
    (body.heart === null ||
      (isObject(body.heart) && isWhole(body.heart.average, 1, 300) && isWhole(body.heart.highest, 1, 300))) &&
    typeof body.changeable === 'boolean'
  );
}

const round = (n: number) => Math.round(n * 100) / 100;
const sum = (sets: ReviewedSet[], what: 'reps' | 'seconds') => sets.reduce((total, s) => total + (s[what] ?? 0), 0);
export const topWeight = (sets: ReviewedSet[]) => Math.max(0, ...sets.map((s) => s.weight ?? 0));

/** The usual rest between an exercise's sets, to 5 seconds; null when none can be told. */
export function usualRest(rests: (number | null)[]): number | null {
  const known = rests.filter((r): r is number => r !== null);
  if (known.length === 0) return null;
  return Math.round(known.reduce((total, r) => total + r, 0) / known.length / 5) * 5;
}

/** What an exercise came to against the time before: the numbers a review may say of it, and the request spells out. */
export function against(sets: ReviewedSet[], before: ReviewedSet[]) {
  return {
    weight: round(topWeight(sets) - topWeight(before)),
    reps: sum(sets, 'reps') - sum(before, 'reps'),
    seconds: sum(sets, 'seconds') - sum(before, 'seconds'),
    sets: sets.length - before.length,
  };
}

/** What a number measures, by the word after it. */
type Measure = 'weight' | 'reps' | 'sets' | 'time' | 'pulse' | 'ago';
const measures: Record<string, Measure> = {
  kg: 'weight', kilo: 'weight', kilos: 'weight', lb: 'weight', lbs: 'weight', pounds: 'weight',
  rep: 'reps', reps: 'reps',
  set: 'sets', sets: 'sets',
  second: 'time', seconds: 'time', sec: 'time', s: 'time', minute: 'time', minutes: 'time', min: 'time',
  bpm: 'pulse', beats: 'pulse',
  day: 'ago', days: 'ago', week: 'ago', weeks: 'ago', month: 'ago', months: 'ago',
};

/** Words that make the number after them how far something moved, and which way: "lost five reps", "up 2.5 kg". */
const moves: Record<string, 'up' | 'down'> = { gained: 'up', up: 'up', lost: 'down', dropped: 'down', down: 'down' };

/** Every number a review of this workout may say, by what it measures: what it was told, what those come to, and what it changes. */
function numbersOf(request: WorkoutReviewRequest, changes: WorkoutChange[]): Record<Measure | 'count' | 'up' | 'down', Set<number>> {
  const known = {
    weight: new Set<number>(),
    reps: new Set<number>(),
    sets: new Set<number>(),
    time: new Set<number>(),
    pulse: new Set<number>(),
    ago: new Set<number>(),
    count: new Set<number>(),
    /** How far anything went up or down, from last time or from set to set. */
    up: new Set<number>(),
    down: new Set<number>(),
  };
  const add = (measure: keyof typeof known, ...values: (number | null | undefined)[]) => {
    for (const v of values) if (v != null) known[measure].add(round(Math.abs(v)));
  };
  // A rest is said in seconds, as 1:30, or in whole minutes and halves of one.
  const time = (seconds: number | null | undefined) => {
    if (seconds != null) add('time', seconds, seconds / 60, Math.floor(seconds / 60), seconds % 60);
  };
  const change = (measure: Measure, by: number) => {
    if (measure === 'time') time(Math.abs(by));
    else add(measure, by);
    if (by !== 0) add(by > 0 ? 'up' : 'down', by, ...(measure === 'time' ? [by / 60] : []));
  };
  const ago = (days: number) => add('ago', days, Math.round(days / 7), Math.round(days / 30));
  const sets = (list: ReviewedSet[]) => {
    for (const s of list) {
      add('weight', s.weight);
      add('reps', s.reps);
      time(s.seconds);
      // How many were alike: "three sets of eight".
      add('sets', list.filter((x) => x.reps === s.reps && x.weight === s.weight).length);
    }
    add('sets', list.length);
    add('weight', topWeight(list));
    add('reps', sum(list, 'reps'));
    time(sum(list, 'seconds'));
  };

  add('count', request.exercises.length, request.before.length, request.logged);
  for (const t of [request, ...request.before]) {
    add('time', t.minutes);
    add('sets', t.sets);
    add('weight', t.volume);
  }
  for (const b of request.before) {
    ago(b.days);
    change('time', (request.minutes - b.minutes) * 60);
    change('sets', request.sets - b.sets);
    change('weight', request.volume - b.volume);
  }
  add('pulse', request.heart?.average, request.heart?.highest);

  for (const e of request.exercises) {
    sets(e.sets);
    add('sets', e.planned.sets);
    add('count', e.before.length);
    time(e.planned.rest);
    const rest = usualRest(e.sets.map((s) => s.rest));
    time(rest);
    for (const [i, s] of e.sets.entries()) {
      time(s.rest);
      add('pulse', s.pulse);
      for (const later of e.sets.slice(i + 1)) {
        change('reps', (later.reps ?? 0) - (s.reps ?? 0));
        change('weight', (later.weight ?? 0) - (s.weight ?? 0));
        change('pulse', (later.pulse ?? 0) - (s.pulse ?? 0));
      }
    }
    for (const b of e.before) {
      sets(b.sets);
      ago(b.days);
      time(b.rest);
      const since = against(e.sets, b.sets);
      change('weight', since.weight);
      change('reps', since.reps);
      change('sets', since.sets);
      change('time', since.seconds);
      if (rest !== null && b.rest !== null) change('time', rest - b.rest);
    }
    if (rest !== null && e.planned.rest !== null) change('time', rest - e.planned.rest);
  }
  for (const c of changes) {
    const { planned } = request.exercises[c.exercise];
    if (c.kind === 'rest') {
      time(c.to);
      if (planned.rest !== null) change('time', c.to - planned.rest);
    } else {
      add('sets', c.to);
      change('sets', c.to - (planned.sets ?? 0));
    }
  }
  return known;
}

const counts = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const said = new Map([...counts.map((w, i) => [w, i + 2] as const), ...tens.map((w, i) => [w, (i + 2) * 10] as const)]);

/**
 * Whether every number in `text`, in figures, as a time or in words, is one the workout holds: of what it's said to
 * measure, or of anything when it doesn't say, as in "from 27 reps to 36". "One" is as often not a number, so it's let
 * by. A percentage is never given, so there's never one to say.
 */
function holds(known: ReturnType<typeof numbersOf>, text: string): boolean {
  if (text.includes('%')) return false;
  const tokens = text.toLowerCase().match(/\d+:\d\d|\d[\d,]*(?:\.\d+)?|[a-z]+/g) ?? [];
  return tokens.every((token, i) => {
    const before = tokens[i - 1] ?? '';
    const way = Object.hasOwn(moves, before) ? moves[before] : null;
    const clock = /^(\d+):(\d\d)$/.exec(token);
    if (clock) return known[way ?? 'time'].has(Number(clock[1]) * 60 + Number(clock[2]));
    const n = /^\d/.test(token) ? round(Number(token.replace(/,/g, ''))) : said.get(token);
    if (n === undefined) return true;
    if (way && !known[way].has(n)) return false;
    const next = tokens[i + 1] ?? '';
    const measure = Object.hasOwn(measures, next) ? measures[next] : null;
    return measure ? known[measure].has(n) : Object.values(known).some((set) => set.has(n));
  });
}

/** The pieces of a sentence run together, spaced as writing is, whatever spaces they came with. */
export function sentenceText(parts: Pick<BriefPart, 'text'>[]): string {
  return parts
    .map((p) => p.text.trim())
    .filter(Boolean)
    .reduce((all, text) => (all && !/^[.,;:!?%)’']/.test(text) ? `${all} ${text}` : all + text), '');
}

/** The names' own numbers, as in "21s" or "Push 2", which say nothing of the workout. */
const withoutNames = (text: string, request: WorkoutReviewRequest) =>
  [request.name, ...request.exercises.map((e) => e.name)]
    .filter((name) => /\d/.test(name))
    .reduce((all, name) => all.split(name).join(' '), text);

const joiners =
  /^(?:next time,?|then|and|but|so|also|even though|though|while|after|with|which|you|your|the|to|for|at|on|by|in|a|an)(?=\s|$)/i;

/**
 * The pieces with the words that only join taken off the front of the ones meant to stand out: "and you lost five
 * reps" is "and you" and then the news. Claude often leaves them in, and with everything standing out nothing does.
 */
function standOut(parts: BriefPart[]): BriefPart[] {
  const pieces: BriefPart[] = [];
  const add = (text: string, kind: BriefPart['kind']) => {
    const last = pieces.at(-1);
    if (last?.kind === kind) last.text = sentenceText([last, { text }]);
    else if (text) pieces.push({ text, kind });
  };
  for (const { text, kind } of parts) {
    let rest = text;
    while (kind !== 'joining') {
      const joiner = joiners.exec(rest)?.[0];
      if (!joiner) break;
      add(joiner, 'joining');
      rest = rest.slice(joiner.length).trim();
    }
    add(rest, kind);
  }
  return pieces;
}

/**
 * Claude's answer as a review of `request`, or null when it isn't one to show: it says a number the workout doesn't
 * hold, runs on, or tells someone to do what none of its changes do. A change that makes no sense takes the whole
 * answer with it, as a sentence speaks of it.
 */
export function checkWorkoutReview(value: unknown, request: WorkoutReviewRequest): WorkoutReview | null {
  if (!isObject(value) || !Array.isArray(value.sentences) || !Array.isArray(value.changes)) return null;

  const changes: WorkoutChange[] = [];
  for (const c of value.changes) {
    if (!request.changeable || changes.length === MAX_WORKOUT_CHANGES) return null;
    if (!isObject(c) || !oneOf(workoutChangeKinds, c.kind)) return null;
    if (!isWhole(c.exercise, 0, request.exercises.length - 1)) return null;
    const { kind, exercise } = c;
    if (changes.some((other) => other.kind === kind && other.exercise === exercise)) return null;
    const { planned } = request.exercises[exercise];
    // Only what's in the template can be changed there.
    if (planned.sets === null) return null;
    // Advice to keep to the plan is fair, with nothing to save.
    if (c.to === (kind === 'rest' ? planned.rest : planned.sets)) continue;
    if (kind === 'rest') {
      if (!isWhole(c.to, LEAST_REST, MOST_REST) || c.to % 15 !== 0) return null;
    } else if (!isWhole(c.to, 1, MOST_SETS) || Math.abs(c.to - planned.sets) > 2) {
      return null;
    }
    changes.push({ kind, exercise, to: c.to });
  }

  const known = numbersOf(request, changes);
  const sentences: BriefSentence[] = [];
  let words = 0;
  for (const s of value.sentences) {
    if (!isObject(s) || !Array.isArray(s.parts) || s.parts.length === 0) return null;
    const exercise = isWhole(s.exercise, 0, request.exercises.length - 1) ? s.exercise : null;
    const parts: BriefPart[] = [];
    for (const p of s.parts) {
      if (!isObject(p) || typeof p.text !== 'string' || !oneOf(partKinds, p.kind)) return null;
      if (p.text.trim()) parts.push({ text: p.text.trim(), kind: p.kind });
    }
    if (parts.length === 0) return null;
    const text = sentenceText(parts);
    if (!holds(known, withoutNames(text, request))) return null;
    words += text.split(/\s+/).length;
    sentences.push({ parts: standOut(parts), exercise });
  }
  if (sentences.length === 0 || sentences.length > 7 || words > MAX_WORDS) return null;
  if (!sentences.some((s) => s.parts.some((p) => p.kind === 'fact'))) return null;
  // Changes nobody was told of, or advice with nothing behind it to save.
  if (changes.length > 0 && !sentences.some((s) => s.parts.some((p) => p.kind === 'next'))) return null;
  return { sentences, changes };
}

/** What a review says to do next time, on its own: "Rest two minutes on Incline and add a Lateral Raise set." */
export function adviceOf(review: WorkoutReview): string {
  const text = review.sentences
    .filter((s) => s.parts.some((p) => p.kind === 'next'))
    .map((s) => sentenceText(s.parts))
    .join(' ')
    .replace(/^(next time|next week|next workout),? /i, '');
  return text && text[0].toUpperCase() + text.slice(1);
}
