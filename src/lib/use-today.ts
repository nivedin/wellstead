import { useMemo, useState } from 'react';

import {
  getExercisesInOrder,
  getSessionsByExercise,
  getTemplateExercises,
  type PlannedExercise,
} from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import { getWeekDays, streakTables } from '@/db/streak';
import type { TemplateSummary } from '@/db/templates';
import type { Muscle, Unit } from '@/db/types';
import { templateTables, useQuery, useSettings, workoutTables } from '@/db/use-query';
import {
  getFinishSummary,
  getLastTemplateSeconds,
  getLastWorkout,
  getPreviousWorkout,
  getWorkoutDetail,
  listRecordsSince,
  matchPrevious,
} from '@/db/workouts';

import { addDays, daysAgo, startOfDay, startOfWeek, weekdayName } from './days';
import { equipmentLabel, withoutEquipment } from './labels';
import { workedMuscles, type WorkedMuscle } from './muscle-progress';
import { nextPlanned, plannedDay } from './next-template';
import { setNow, type Now } from './one/now';
import { filledFrom } from './one/values';
import { setTitle } from './one/words';
import { suggestTarget, type PastSession } from './progression';
import { rankTemplates, recovering, restedAt, restedMuscles } from './recommend';
import { formatSetWithUnit, formatToDoWithUnit, hasValues } from './set-format';
import { useShownWorkout } from './starting';
import { stancesOf, type Stance } from './tabs/stance';
import {
  allDone,
  doneTotal,
  lastSets,
  planEquipment,
  plannedWork,
  planTarget,
  readyLabel,
  recoveringNote,
  recoveringWork,
  setProgress,
  sinceLastTime,
  targetGain,
  templateMuscles,
  todaySections,
  todayState,
  workoutSize,
  type TodaySection,
} from './today';
import { upNext } from './up-next';
import { useUpNextInputs } from './use-up-next';

/** What Today's first screen is about, and what it says of it. */
export type Hero = {
  /** What the workout trains, or on a rest day what's still recovering; and its exercises, for one that's all of the body. */
  worked: WorkedMuscle[];
  exercises: { muscle: Muscle }[];
} & (
  | {
      state: 'ready' | 'back' | 'first';
      name: string;
      /** Why this one, or what it trains. */
      reason?: string;
      /** What today asks of the first lift done before. */
      lift?: { name: string; value: string; gain: string | null };
      /** Its exercises, where nothing's asked of any yet. */
      first?: string[];
      size?: string;
    }
  | {
      state: 'progress';
      name: string;
      workoutId: string;
      startedAt: number;
      /** The share of its sets done, and what those have trained. */
      share: number;
      done: WorkedMuscle[];
      /** The set to do: the same the workout's page has in front. */
      now?: { name: string; value: string | null };
      sets?: string;
    }
  | {
      state: 'done';
      name: string;
      workoutId: string;
      total: { figures: string; word: string };
      minutes: number;
      sets: number;
      /** The best set that beat every one before. */
      best?: { name: string; set: string };
    }
  | { state: 'rest'; reason?: string; next?: { name: string; when: string; trains: string } }
);

/** An exercise of today's workout: what it asks, or how far it's got. */
export type PlanRow = {
  key: string;
  id: string;
  /** With its equipment, which its picture goes by. */
  name: string;
  muscle: Muscle;
  /** "3 × 8 · 80 kg"; once it's done, what was: "80 kg × 8, 8, 8". */
  ask: string | null;
  /** How much more that is than last time. */
  gain: string | null;
  /** Its turn, and the set to do: "Set 1 of 4". */
  now: string | null;
  done: boolean;
  /** What it did last time, or before there was one what it's done with. */
  last: string;
};

/** What Today shows under its first screen: `sections` in order, each holding something. */
export type TodayMore = {
  sections: TodaySection[];
  /** The workout to start or the one that's running, an exercise a row. */
  plan?: { sets: string; equipment?: string; rows: PlanRow[] };
  /** What a finished workout did past the one before it, from that one's day. */
  since?: { day?: string; rows: { exercise_id: string; name: string; set: string; gain: string }[] };
  /** The next planned days; without a plan, what comes next, which has no day. */
  next?: { day?: number; name: string; muscles: string; template?: TemplateSummary }[];
  /** Muscles still recovering, soonest ready first, each with how tired it is, then those trained lately that are ready. */
  recovery?: {
    recovering: { muscle: Muscle; tiredness: number; ready: { text: string; spoken: string } }[];
    ready: Muscle[];
  };
  /** This week's new bests, the latest an exercise. */
  bests?: { exercise_id: string; name: string; day: string; set: string }[];
  /** Templates other than today's, best for today first, each with the figure that stands for it. */
  others?: { template: TemplateSummary; stance: Stance; last?: string }[];
};

/** Muscles Recovery names; full-body work and cardio aren't one. */
const named = (muscle: Muscle) => muscle !== 'full_body' && muscle !== 'cardio';

/** What was known last, till what comes next is: between the two there'd be a blank, as when a workout starts. */
function useLastKnown<T>(value: T | undefined): T | undefined {
  const key = JSON.stringify(value);
  const [last, setLast] = useState({ key, value });
  if (value !== undefined && last.key !== key) setLast({ key, value });
  return value ?? last.value;
}

/**
 * Everything Today shows about training: its first screen, this week, what's under those, and what Start begins. Each
 * is undefined until known. `paused` holds what's only for starting, while Today isn't in view.
 */
export function useToday(now: number, today: number, paused: boolean) {
  const settings = useSettings();
  const active = useShownWorkout();
  const inputs = useUpNextInputs(today, paused);
  const pick = inputs && upNext(inputs, now, today);
  const last = useQuery(getLastWorkout, [], { tables: ['workout'] });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'] });
  const workouts = useQuery((db) => getWeekDays(db, startOfWeek(today)), [today], { tables: streakTables });

  const plannedDays = planned && new Set(planned.keys());
  const state =
    active === undefined || last === undefined || !plannedDays
      ? undefined
      : todayState({
          active: active !== null,
          last: last?.started_at ?? null,
          today,
          restDay: plannedDays.size > 0 && !plannedDays.has(new Date(today).getDay()),
        });

  // The running workout, or today's finished one.
  const shownId = (state === 'progress' ? active?.id : state === 'done' ? last?.id : null) ?? null;
  const detail = useQuery((db) => (shownId ? getWorkoutDetail(db, shownId) : Promise.resolve(null)), [shownId], {
    tables: workoutTables,
  });
  const summaryId = state === 'done' ? shownId : null;
  const summary = useQuery((db) => (summaryId ? getFinishSummary(db, summaryId) : Promise.resolve(null)), [summaryId], {
    tables: workoutTables,
  });
  const previous = useQuery((db) => (summaryId ? getPreviousWorkout(db, summaryId) : Promise.resolve(null)), [summaryId], {
    tables: workoutTables,
  });

  // The workout to start.
  const templateId = pick?.template?.id ?? null;
  const planIds = pick?.plan?.exercise_ids ?? [];
  const toStart = useQuery(
    (db) => (templateId ? getTemplateExercises(db, templateId) : getExercisesInOrder(db, planIds)),
    [templateId, planIds],
    { tables: templateTables, paused },
  );
  const seconds = useQuery(
    (db) => (templateId ? getLastTemplateSeconds(db, templateId) : Promise.resolve(null)),
    [templateId],
    { tables: ['workout'], paused },
  );
  const startIds = toStart?.map((exercise) => exercise.id) ?? null;
  const sessions = useQuery(
    (db) => (startIds ? getSessionsByExercise(db, startIds, null) : Promise.resolve(null)),
    [startIds],
    { tables: workoutTables, paused },
  );
  // What the running workout's exercises did before it.
  const runningIds = state === 'progress' && detail ? detail.exercises.map((entry) => entry.exercise_id) : null;
  const before = useQuery(
    (db) => (runningIds && shownId ? getSessionsByExercise(db, runningIds, shownId) : Promise.resolve(null)),
    [runningIds, shownId],
    { tables: workoutTables },
  );
  const ready = state === 'ready';
  const records = useQuery(
    (db) => (ready ? listRecordsSince(db, startOfWeek(today)) : Promise.resolve(null)),
    [ready, today],
    { tables: workoutTables, paused },
  );
  const log = inputs?.log;
  // Found an hour at a time, so worked out once a minute rather than at every render.
  const restTimes = useMemo(() => log && restedAt(log, now), [log, now]);

  const week = workouts && plannedDays ? { workouts, planned: plannedDays } : undefined;

  const targetOf = (exercise: PlannedExercise, past: PastSession[] | undefined) => {
    if (!settings || !past?.length) return null;
    return suggestTarget({
      sessions: past,
      exercise,
      goal: settings.training_goal,
      unit: exercise.unit ?? settings.unit,
      now,
      // Welcome Back is a break ending, so its loads ease back.
      afterBreak: state === 'back',
    });
  };

  // The set the workout's page has in front.
  const current = state === 'progress' && detail ? setNow(detail, null) : null;

  const hero = ((): Hero | undefined => {
    if (!settings || state === undefined) return undefined;
    const unit = settings.unit;

    if (state === 'progress' || state === 'done') {
      if (!detail) return undefined;
      const work = (done: boolean) =>
        plannedWork(
          detail.exercises.map((entry) => ({
            name: entry.exercise.name,
            muscle: entry.exercise.muscle,
            sets: entry.sets.filter((set) => set.tag !== 'warmup' && (!done || set.completed_at != null)).length,
          })),
        );
      const about = { name: detail.name, workoutId: detail.id, exercises: detail.exercises.map((entry) => entry.exercise) };

      if (state === 'progress') {
        if (before === undefined) return undefined;
        const { done, total } = setProgress(detail.exercises);
        return {
          ...about,
          state,
          startedAt: detail.started_at,
          share: total > 0 ? done / total : 0,
          done: workedMuscles(
            detail.exercises.map((entry) => ({
              name: entry.exercise.name,
              muscle: entry.exercise.muscle,
              sets: entry.sets.filter((set) => set.tag !== 'warmup' && set.completed_at != null).length,
            })),
          ),
          now: current ? { name: withoutEquipment(current.entry.exercise.name), value: valueOf(current, before, unit) } : undefined,
          sets:
            total > 0
              ? [current && setTitle(current.entry.sets, current.set), `${done} of ${total} ${total === 1 ? 'set' : 'sets'}`].filter(Boolean).join(' · ')
              : undefined,
          worked: work(false),
        };
      }

      if (!summary) return undefined;
      const minutes = Math.max(1, Math.round(summary.seconds / 60));
      const record = summary.records[0];
      return {
        ...about,
        state,
        name: summary.name,
        total: doneTotal(summary.volume_kg, minutes, unit),
        minutes,
        sets: summary.set_count,
        best: record && {
          name: withoutEquipment(record.name),
          set: formatSetWithUnit(record.set, record.kind, record.unit ?? unit),
        },
        worked: work(true),
      };
    }

    if (pick === undefined || !toStart) return undefined;
    const nextName = pick?.template?.name ?? pick?.plan?.name;

    if (state === 'rest') {
      if (!log) return undefined;
      const tired = recovering(log, now);
      return {
        state,
        reason: recoveringNote(tired),
        next:
          nextName && pick?.daysAway != null
            ? {
                name: nextName,
                when: pick.daysAway === 1 ? 'tomorrow' : plannedDay(pick.daysAway, today),
                trains: musclesIn(toStart),
              }
            : undefined,
        worked: recoveringWork(tired),
        exercises: [],
      };
    }

    if (seconds === undefined || sessions === undefined) return undefined;
    // The target is for the first lift done before.
    const lift = toStart.find((exercise) => (sessions?.get(exercise.id)?.length ?? 0) > 0);
    const liftUnit = lift?.unit ?? unit;
    const target = lift ? targetOf(lift, sessions?.get(lift.id)) : null;
    return {
      state,
      name: nextName ?? 'Empty Workout',
      reason: state === 'first' ? 'Your first workout' : target?.why === 'Ease back' && state === 'back' ? 'Lighter loads to ease back in' : (pick?.reason ?? (musclesIn(toStart) || undefined)),
      lift:
        lift && target
          ? {
              name: withoutEquipment(lift.name),
              value: formatSetWithUnit(target, lift.kind, liftUnit),
              gain: targetGain(target, sessions!.get(lift.id)![0].sets, liftUnit),
            }
          : undefined,
      first: toStart.length > 0 ? toStart.map((exercise) => withoutEquipment(exercise.name)) : undefined,
      size: workoutSize(
        toStart.length,
        toStart.reduce((sum, exercise) => sum + exercise.sets, 0),
        seconds,
      ),
      worked: plannedWork(toStart),
      exercises: toStart,
    };
  })();

  // All of it at once, so nothing below shifts as each part arrives.
  const more = ((): TodayMore | undefined => {
    if (!settings || state === undefined || !inputs || !log || !restTimes) return undefined;
    const unit = settings.unit;
    const wanted = todaySections[state];
    const more: TodayMore = { sections: [] };

    if (wanted.includes('plan')) {
      const running = state === 'progress';
      if (running ? !detail || before === undefined : !toStart || sessions === undefined) return undefined;
      const exercises: PlannedExercise[] = running
        ? detail!.exercises.map((entry) => ({ ...entry.exercise, sets: entry.sets.filter((set) => set.tag !== 'warmup').length }))
        : toStart!;
      if (exercises.length > 0) {
        const sets = running ? setProgress(detail!.exercises).total : exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
        more.plan = {
          sets: `${sets} ${sets === 1 ? 'set' : 'sets'}`,
          equipment: planEquipment(exercises),
          rows: exercises.map((exercise, i) => {
            const shown = exercise.unit ?? unit;
            const past = (running ? before : sessions)?.get(exercise.id);
            const last = past?.[0] && lastSets(past[0].sets, exercise.kind, shown);
            const row = {
              key: `${exercise.id}-${i}`,
              id: exercise.id,
              name: exercise.name,
              muscle: exercise.muscle,
              gain: null,
              now: null,
              done: false,
              last: last ? `Last ${last}` : equipmentLabel[exercise.equipment],
            };
            const entry = running ? detail!.exercises[i] : null;
            if (entry && allDone(entry))
              return { ...row, done: true, ask: lastSets(entry.sets, exercise.kind, shown) };
            if (entry && current?.entry.id === entry.id)
              return { ...row, now: setTitle(entry.sets, current.set), ask: valueOf(current, before ?? null, unit) };
            const target = targetOf(exercise, past);
            return {
              ...row,
              ask: planTarget(exercise.sets, target, exercise.kind, shown),
              gain: target && !running ? targetGain(target, past![0].sets, shown) : null,
            };
          }),
        };
      }
    }

    if (wanted.includes('since')) {
      if (!summary || previous === undefined) return undefined;
      const rows = sinceLastTime(summary.exercises, previous?.exercises ?? [], unit);
      if (rows.length > 0) {
        const at = previous && new Date(previous.started_at);
        more.since = {
          day: at?.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'long',
            year: at.getFullYear() === new Date(today).getFullYear() ? undefined : 'numeric',
          }),
          rows,
        };
      }
    }

    if (wanted.includes('next')) {
      const next: TodayMore['next'] = nextPlanned(inputs.schedule, today, 2).flatMap(({ day, templateId }) => {
        const template = inputs.templates.find((t) => t.id === templateId);
        return template ? [{ day, name: template.name, template, muscles: templateMuscles(inputs.work, template.id, 3) }] : [];
      });
      if (next.length === 0 && state === 'done') {
        if (pick === undefined || !toStart) return undefined;
        const name = pick?.template?.name ?? pick?.plan?.name;
        if (name) next.push({ name, template: pick?.template, muscles: musclesIn(toStart) });
      }
      if (next.length > 0) more.next = next;
    }

    if (wanted.includes('recovery')) {
      const tired = new Map(recovering(log, now).map((m) => [m.muscle, m.tiredness]));
      const waiting = restTimes
        .filter((m) => named(m.muscle))
        .map((m) => ({ muscle: m.muscle, tiredness: tired.get(m.muscle) ?? 0, ready: readyLabel(m.at, now) }));
      const rested = restedMuscles(log, now);
      if (waiting.length > 0 || rested.length > 0) more.recovery = { recovering: waiting, ready: rested };
    }

    if (wanted.includes('bests')) {
      if (!records) return undefined;
      // Newest first, so an exercise's first is its latest.
      const latest = new Map<string, (typeof records)[number]>();
      for (const record of records) if (!latest.has(record.exercise_id)) latest.set(record.exercise_id, record);
      if (latest.size > 0) {
        more.bests = [...latest.values()].map((record) => {
          const day = startOfDay(record.at);
          return {
            exercise_id: record.exercise_id,
            name: withoutEquipment(record.name),
            day: day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : weekdayName(new Date(day).getDay(), 'long'),
            set: formatSetWithUnit(record.set, record.kind, record.unit ?? unit),
          };
        });
      }
    }

    if (wanted.includes('others')) {
      // The template the page is about isn't another; a rest day is about none.
      const shown = state === 'done' ? detail?.template_id : state === 'rest' ? null : pick?.template?.id;
      if (state === 'done' && !detail) return undefined;
      const stances = stancesOf(inputs.templates.map((template) => template.id), inputs.work);
      const others = rankTemplates({ ...inputs, now })
        .filter((template) => template.id !== shown)
        .map((template) => {
          const done = inputs.lastDone.get(template.id);
          return { template, stance: stances.get(template.id)!, last: done ? daysAgo(done, today) : undefined };
        });
      if (others.length > 0) more.others = others;
    }

    more.sections = wanted.filter((section) => more[section] !== undefined);
    return more;
  })();

  return { hero: useLastKnown(hero), pick, week, more };
}

/** The set to do as it would be logged: what it holds, and last time's where it holds nothing. Null with neither. */
function valueOf({ entry, set }: Now, before: Map<string, PastSession[]> | null, unit: Unit): string | null {
  const { kind } = entry.exercise;
  const last = matchPrevious(entry.sets, before?.get(entry.exercise_id)?.[0]?.sets ?? []).get(set.id);
  const values = filledFrom(set, last);
  return hasValues(values, kind) ? formatToDoWithUnit(values, kind, entry.exercise.unit ?? unit) : null;
}

/** The muscles some exercises are aimed at, the most sets first: "Chest, Shoulders, Triceps". */
const musclesIn = (exercises: PlannedExercise[]) =>
  templateMuscles(
    exercises.map((exercise) => ({ template_id: '', muscle: exercise.muscle, sets: exercise.sets })),
    '',
    3,
  );
