import type { Muscle, TrainingGoal } from '@/db/types';

import { muscleLabel } from './labels';
import { isCompound, muscleWork } from './muscle-work';
import { activeTemplates, plannedTemplate } from './next-template';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Weekly sets a muscle should get. Growth rises with volume to about 10+ (Schoenfeld et al., 2017). */
export const weeklySets: Record<TrainingGoal, number> = { muscle: 12, strength: 8, lean: 8, fitness: 6 };

/** Hours for a muscle to shed half its fatigue, so a hard session has mostly cleared in 48–72 hours. */
const HALF_LIFE = 24;
const FASTEST_HALF_LIFE = 12;
/** Sessions on a muscle before its own rhythm is trusted over the default. */
const SESSIONS_TO_LEARN = 4;
/** Fatigue at which a muscle counts as not ready at all: a full session's sets. */
const FULL_FATIGUE = 8;
/** A set to failure takes longer to recover from (Morán-Navarro et al., 2017). */
const HARD_SET = 1.5;

const RECOVERED = 0.6;
/** Direct work on a muscle this recently rules it out, however fast it seems to recover. */
const MIN_REST_HOURS = 48;
/** Sets behind before it's worth saying so. */
const WORTH_SAYING = 3;

const WEIGHTS = { readiness: 0.45, need: 0.35, rotation: 0.2 };

/** Muscles that belong in one session. A planned workout stays within one of these. */
const SPLITS: Muscle[][] = [
  ['chest', 'shoulders', 'triceps'],
  ['back', 'biceps', 'forearms'],
  ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'],
  ['abs'],
];
const FEWEST_EXERCISES = 3;
const MOST_EXERCISES = 8;

/** An exercise in a finished workout. `hard_sets` were to failure or RPE 9.5+. */
export type LoggedExercise = {
  exercise_id: string;
  at: number;
  name: string;
  muscle: Muscle;
  sets: number;
  hard_sets: number;
  /** Set once the exercise has been deleted: it still counts as trained, but is never planned. */
  gone?: number;
};
/** An exercise and its working sets. */
export type ExerciseWork = { name: string; muscle: Muscle; sets: number };
/** An exercise in a template. */
export type TemplateWork = ExerciseWork & { template_id: string };
/**
 * `readiness` runs from 0, just trained, to 1, recovered. `weekSets` are from the last seven days.
 * `hoursRested` is since it was last trained directly, not as a helper.
 */
export type MuscleState = { readiness: number; weekSets: number; hoursRested: number };
/** A workout built from exercises already done, for when no template suits today. */
export type PlannedWorkout = { name: string; exercise_ids: string[]; exercise_names: string; muscles: Muscle[] };
/** A template, or a planned workout when none suits. */
export type UpNextPick<T> =
  | { template: T; plan?: undefined; reason?: string; daysAway?: number }
  | { template?: undefined; plan: PlannedWorkout; reason?: string; daysAway?: undefined };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Someone who comes back to a muscle every 2 days and keeps going recovers faster than the default. */
function halfLife(sessions: number[]): number {
  if (sessions.length < SESSIONS_TO_LEARN) return HALF_LIFE;
  const sorted = [...new Set(sessions)].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((at, i) => (at - sorted[i]) / HOUR);
  if (gaps.length === 0) return HALF_LIFE;
  return Math.min(HALF_LIFE, Math.max(FASTEST_HALF_LIFE, median(gaps) / 3));
}

export function muscleStates(log: LoggedExercise[], now: number): Map<Muscle, MuscleState> {
  const byMuscle = new Map<Muscle, { at: number; sets: number; load: number; direct: boolean }[]>();
  for (const entry of log) {
    const load = entry.sets - entry.hard_sets + entry.hard_sets * HARD_SET;
    for (const [muscle, share] of Object.entries(muscleWork(entry.name, entry.muscle)) as [Muscle, number][]) {
      const rows = byMuscle.get(muscle) ?? [];
      rows.push({ at: entry.at, sets: entry.sets * share, load: load * share, direct: muscle === entry.muscle });
      byMuscle.set(muscle, rows);
    }
  }

  const states = new Map<Muscle, MuscleState>();
  for (const [muscle, rows] of byMuscle) {
    const half = halfLife(rows.map((r) => r.at));
    let fatigue = 0;
    let weekSets = 0;
    let hoursRested = Infinity;
    for (const { at, sets, load, direct } of rows) {
      fatigue += load * 0.5 ** ((now - at) / HOUR / half);
      if (now - at < 7 * DAY) weekSets += sets;
      if (direct) hoursRested = Math.min(hoursRested, (now - at) / HOUR);
    }
    states.set(muscle, { readiness: 1 - Math.min(1, fatigue / FULL_FATIGUE), weekSets, hoursRested });
  }
  return states;
}

const ready = (state?: MuscleState) => state?.readiness ?? 1;

export const rested = (state?: MuscleState) =>
  !state || (state.readiness >= RECOVERED && state.hoursRested >= MIN_REST_HOURS);

/** The muscles not yet rested, most tired first, each with how tired: 1 just trained, towards 0 as it recovers. */
export function recovering(log: LoggedExercise[], now: number): { muscle: Muscle; tiredness: number }[] {
  return [...muscleStates(log, now)]
    .filter(([, state]) => !rested(state))
    .map(([muscle, state]) => ({ muscle, tiredness: 1 - state.readiness }))
    .sort((a, b) => b.tiredness - a.tiredness);
}

/**
 * The muscles not yet rested, each with when it will be, soonest first: found an hour at a time,
 * up to a week ahead.
 */
export function restedAt(log: LoggedExercise[], now: number): { muscle: Muscle; at: number }[] {
  const waiting = new Set(recovering(log, now).map((m) => m.muscle));
  const found: { muscle: Muscle; at: number }[] = [];
  for (let at = now + HOUR; waiting.size > 0 && at <= now + 7 * DAY; at += HOUR) {
    const states = muscleStates(log, at);
    for (const muscle of waiting) {
      if (!rested(states.get(muscle))) continue;
      found.push({ muscle, at });
      waiting.delete(muscle);
    }
  }
  return found;
}

/** The muscles trained directly in `log` that are rested now, in the usual order. */
export function restedMuscles(log: LoggedExercise[], now: number): Muscle[] {
  const states = muscleStates(log, now);
  const trained = new Set(log.map((entry) => entry.muscle));
  return (Object.keys(muscleLabel) as Muscle[]).filter(
    (muscle) => trained.has(muscle) && muscle !== 'full_body' && muscle !== 'cardio' && rested(states.get(muscle)),
  );
}

/** Sets per muscle, largest first. */
export function setsPerMuscle(work: ExerciseWork[]): [Muscle, number][] {
  const sets = new Map<Muscle, number>();
  for (const row of work) {
    for (const [muscle, share] of Object.entries(muscleWork(row.name, row.muscle)) as [Muscle, number][]) {
      sets.set(muscle, (sets.get(muscle) ?? 0) + row.sets * share);
    }
  }
  return [...sets].sort((a, b) => b[1] - a[1]);
}

function musclesOf(templateId: string, work: TemplateWork[]): [Muscle, number][] {
  return setsPerMuscle(work.filter((row) => row.template_id === templateId));
}

function score(
  muscles: [Muscle, number][],
  states: Map<Muscle, MuscleState>,
  target: number,
  daysSince: number,
): number {
  const total = muscles.reduce((sum, [, sets]) => sum + sets, 0);
  const rotation = Math.min(1, daysSince / 7);
  if (total === 0) return WEIGHTS.rotation * rotation;
  let readiness = 0;
  let need = 0;
  for (const [muscle, sets] of muscles) {
    const state = states.get(muscle);
    readiness += ready(state) * sets;
    need += Math.max(0, 1 - (state?.weekSets ?? 0) / target) * sets;
  }
  return (WEIGHTS.readiness * readiness + WEIGHTS.need * need) / total + WEIGHTS.rotation * rotation;
}

const names = (muscles: Muscle[]) => muscles.map((m) => muscleLabel[m]).join(' and ');

/** What a template is for: the two muscles it trains most directly, never a helper. */
function mainMuscles(templateId: string, work: TemplateWork[]): Muscle[] {
  const sets = new Map<Muscle, number>();
  for (const row of work) {
    if (row.template_id !== templateId || row.muscle === 'cardio' || row.muscle === 'full_body') continue;
    sets.set(row.muscle, (sets.get(row.muscle) ?? 0) + row.sets);
  }
  return [...sets]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([muscle]) => muscle);
}

function reasonFor(main: Muscle[], states: Map<Muscle, MuscleState>, target: number): string | undefined {
  if (main.length === 0) return undefined;
  const tired = main.filter((m) => !rested(states.get(m)));
  if (tired.length > 0) return `${names(tired)} still recovering`;
  const behind = main
    .map((muscle) => ({ muscle, done: Math.round(states.get(muscle)?.weekSets ?? 0) }))
    .filter(({ muscle, done }) => target - done >= WORTH_SAYING && ready(states.get(muscle)) >= RECOVERED)
    .sort((a, b) => a.done - b.done);
  if (behind.length > 0) return `${muscleLabel[behind[0].muscle]} ${behind[0].done} of ${target} sets this week`;
  return `${names(main)} recovered`;
}

/**
 * A workout for the muscles that are rested and furthest behind this week, from one split so it
 * makes sense as a session, using exercises already done, as many as a usual workout has.
 */
export function planWorkout(
  log: LoggedExercise[],
  states: Map<Muscle, MuscleState>,
  target: number,
): PlannedWorkout | null {
  const own = new Map<string, LoggedExercise & { sessions: number }>();
  const perSession = new Map<number, number>();
  for (const entry of log) {
    own.set(entry.exercise_id, { ...entry, sessions: (own.get(entry.exercise_id)?.sessions ?? 0) + 1 });
    perSession.set(entry.at, (perSession.get(entry.at) ?? 0) + 1);
  }
  if (perSession.size === 0) return null;
  const size = Math.min(MOST_EXERCISES, Math.max(FEWEST_EXERCISES, median([...perSession.values()])));
  const behind = (muscle: Muscle) => Math.max(0, target - (states.get(muscle)?.weekSets ?? 0));
  const usual = [...own.values()].filter((exercise) => !exercise.gone).sort((a, b) => b.sessions - a.sessions);

  const [split] = SPLITS.map((split) => {
    const queues = split
      .filter((muscle) => rested(states.get(muscle)))
      .sort((a, b) => behind(b) - behind(a))
      .map((muscle) => ({ muscle, exercises: usual.filter((exercise) => exercise.muscle === muscle) }))
      .filter(({ exercises }) => exercises.length > 0);
    return {
      queues,
      count: queues.reduce((sum, { exercises }) => sum + exercises.length, 0),
      behind: queues.reduce((sum, { muscle }) => sum + behind(muscle), 0),
    };
  })
    .filter(({ count }) => count >= FEWEST_EXERCISES)
    .sort((a, b) => b.behind - a.behind);
  if (!split) return null;

  // Takes turns, most behind first, so one muscle can't fill the session.
  const chosen: (typeof usual)[number][] = [];
  for (let round = 0; chosen.length < Math.min(size, split.count); round++) {
    for (const { exercises } of split.queues) {
      if (exercises[round] && chosen.length < size) chosen.push(exercises[round]);
    }
  }
  chosen.sort((a, b) => Number(isCompound(b.name)) - Number(isCompound(a.name)));

  const main = split.queues
    .map(({ muscle }) => muscle)
    .filter((muscle) => chosen.some((exercise) => exercise.muscle === muscle))
    .slice(0, 2);
  return {
    name: names(main),
    exercise_ids: chosen.map((exercise) => exercise.exercise_id),
    exercise_names: chosen.map((exercise) => exercise.name).join(', '),
    muscles: main,
  };
}

/**
 * The template in rotation that scores best on recovery, what's behind this week and time since
 * last done, among those whose muscles have rested. With none, a planned workout, and only with
 * too little logged to plan from, a template that's still recovering.
 */
export function recommendNext<T extends { id: string; created_at: number }>({
  templates,
  lastDone,
  log,
  work,
  goal,
  now,
}: {
  templates: T[];
  lastDone: Map<string, number>;
  log: LoggedExercise[];
  work: TemplateWork[];
  goal: TrainingGoal;
  now: number;
}): UpNextPick<T> | null {
  const candidates = activeTemplates(templates, lastDone, now);
  const states = muscleStates(log, now);
  const target = weeklySets[goal];

  const bestOf = (options: T[]) => {
    let best: { template: T; score: number; done: number } | null = null;
    for (const template of options) {
      const done = lastDone.get(template.id) ?? 0;
      const value = score(musclesOf(template.id, work), states, target, (now - done) / DAY);
      const higher = !best || value > best.score + 1e-9;
      const tied = best && Math.abs(value - best.score) <= 1e-9 && done < best.done;
      if (higher || tied) best = { template, score: value, done };
    }
    return best?.template;
  };

  const suited = bestOf(candidates.filter((t) => mainMuscles(t.id, work).every((m) => rested(states.get(m)))));
  if (!suited) {
    const plan = planWorkout(log, states, target);
    if (plan) return { plan, reason: reasonFor(plan.muscles, states, target) };
  }

  const template = suited ?? bestOf(candidates) ?? templates[0];
  if (!template) return null;
  return {
    template,
    reason: log.length > 0 ? reasonFor(mainMuscles(template.id, work), states, target) : undefined,
  };
}

/** What the card says of a template today, as `recommendNext` words it. Nothing before anything's logged. */
export function templateReason(
  templateId: string,
  { log, work, goal, now }: { log: LoggedExercise[]; work: TemplateWork[]; goal: TrainingGoal; now: number },
): string | undefined {
  if (log.length === 0) return undefined;
  return reasonFor(mainMuscles(templateId, work), muscleStates(log, now), weeklySets[goal]);
}

/**
 * Every template, best for today first, as `recommendNext` weighs them: those in rotation before the
 * rest, those whose muscles have rested before those still recovering, then by score, and the
 * longest undone first when two tie.
 */
export function rankTemplates<T extends { id: string; created_at: number }>({
  templates,
  lastDone,
  log,
  work,
  goal,
  now,
}: {
  templates: T[];
  lastDone: Map<string, number>;
  log: LoggedExercise[];
  work: TemplateWork[];
  goal: TrainingGoal;
  now: number;
}): T[] {
  const active = new Set(activeTemplates(templates, lastDone, now).map((template) => template.id));
  const states = muscleStates(log, now);
  const target = weeklySets[goal];
  return templates
    .map((template) => {
      const done = lastDone.get(template.id) ?? 0;
      return {
        template,
        active: active.has(template.id),
        rested: mainMuscles(template.id, work).every((muscle) => rested(states.get(muscle))),
        score: score(musclesOf(template.id, work), states, target, (now - done) / DAY),
        done,
      };
    })
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        Number(b.rested) - Number(a.rested) ||
        b.score - a.score ||
        a.done - b.done,
    )
    .map(({ template }) => template);
}

/** The schedule stays in charge, so a planned workout only gets a word if its muscles are tired. */
export function recoveryNote(
  templateId: string,
  work: TemplateWork[],
  states: Map<Muscle, MuscleState>,
): string | undefined {
  const tired = mainMuscles(templateId, work).filter((m) => !rested(states.get(m)));
  return tired.length > 0 ? `${names(tired)} still recovering` : undefined;
}

/** Up Next, wherever it's shown: the schedule's template, or the recommendation with nothing planned. */
export function pickUpNext<T extends { id: string; created_at: number }>({
  templates,
  schedule,
  lastDone,
  log,
  work,
  goal,
  now,
}: {
  templates: T[];
  schedule: Map<number, string>;
  lastDone: Map<string, number>;
  log: LoggedExercise[];
  work: TemplateWork[];
  goal: TrainingGoal;
  now: number;
}): UpNextPick<T> | null {
  const planned = plannedTemplate(templates, schedule, lastDone, now);
  if (!planned) return recommendNext({ templates, lastDone, log, work, goal, now });
  return {
    template: planned.template,
    daysAway: planned.daysAway,
    reason: recoveryNote(planned.template.id, work, muscleStates(log, now)),
  };
}

/** An exercise the picker could suggest. */
export type Candidate = { id: string; name: string; muscle: Muscle };

/** One from each queue in turn, so no one queue fills the front. */
function takeTurns<T>(queues: T[][]): T[] {
  const out: T[] = [];
  for (let round = 0; queues.some((queue) => round < queue.length); round++) {
    for (const queue of queues) if (round < queue.length) out.push(queue[round]);
  }
  return out;
}

/**
 * Exercises to add to a workout, best first. The workout's splits decide the muscles; an empty one
 * gets the split whose rested muscles are furthest behind this week, and a replacement keeps to the
 * replaced exercise's muscle. The muscles the workout has least of take turns, first with the
 * exercises you do most, then with the library's, compound lifts first. Nothing already in it.
 */
export function recommendExercises({
  workout,
  replacing,
  log,
  library,
  goal,
  now,
}: {
  workout: Candidate[];
  replacing?: Candidate;
  log: LoggedExercise[];
  library: Candidate[];
  goal: TrainingGoal;
  now: number;
}): string[] {
  const states = muscleStates(
    log.filter((entry) => now - entry.at < 28 * DAY),
    now,
  );
  const target = weeklySets[goal];
  const behind = (muscle: Muscle) => Math.max(0, target - (states.get(muscle)?.weekSets ?? 0));
  const taken = new Set([...workout.map((e) => e.id), ...(replacing ? [replacing.id] : [])]);

  const trained = new Set(workout.map((e) => e.muscle));
  const splits = SPLITS.filter((split) => split.some((muscle) => trained.has(muscle)));
  const [furthest] = SPLITS.map((split) => ({
    split,
    behind: split.filter((muscle) => rested(states.get(muscle))).reduce((sum, muscle) => sum + behind(muscle), 0),
  })).sort((a, b) => b.behind - a.behind);
  const focus = replacing ? [replacing.muscle] : splits.length > 0 ? splits.flat() : furthest.split;

  const done = new Map(setsPerMuscle(workout.map((e) => ({ name: e.name, muscle: e.muscle, sets: 1 }))));
  const order = [...focus].sort(
    (a, b) =>
      (done.get(a) ?? 0) - (done.get(b) ?? 0) ||
      Number(rested(states.get(b))) - Number(rested(states.get(a))) ||
      behind(b) - behind(a),
  );

  const sessions = new Map<string, number>();
  const yours = new Map<string, Candidate>();
  for (const entry of log) {
    sessions.set(entry.exercise_id, (sessions.get(entry.exercise_id) ?? 0) + 1);
    yours.set(entry.exercise_id, { id: entry.exercise_id, name: entry.name, muscle: entry.muscle });
  }
  const usual = [...yours.values()].sort((a, b) => sessions.get(b.id)! - sessions.get(a.id)!);
  const lifts = [...library].sort((a, b) => Number(isCompound(b.name)) - Number(isCompound(a.name)));
  const queues = (from: Candidate[]) =>
    order.map((muscle) => from.filter((e) => e.muscle === muscle && !taken.has(e.id)));

  return [...new Set([...takeTurns(queues(usual)), ...takeTurns(queues(lifts))].map((e) => e.id))];
}
