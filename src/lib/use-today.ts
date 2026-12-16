import { useMemo } from 'react';

import {
  getExercisesInOrder,
  getSessionsByExercise,
  getTemplateExercises,
  type PlannedExercise,
} from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import type { TemplateSummary } from '@/db/templates';
import type { Muscle } from '@/db/types';
import { templateTables, useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import {
  getFinishSummary,
  getLastTemplateSeconds,
  getLastWorkout,
  getPreviousWorkout,
  getTrainingDays,
  getWorkoutDetail,
  listRecordsSince,
} from '@/db/workouts';

import { addDays, daysAgo, startOfDay, startOfWeek, weekdayName } from './days';
import { withoutEquipment } from './labels';
import type { WorkedMuscle } from './muscle-progress';
import { nextPlanned, plannedDay } from './next-template';
import { suggestTarget } from './progression';
import { rankTemplates, recovering, restedAt, restedMuscles } from './recommend';
import { formatSetWithUnit } from './set-format';
import {
  doneLine,
  exerciseSteps,
  lastSets,
  nextSet,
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
  weekCount,
  weekDays,
  workoutSize,
  type Step,
  type TodaySection,
  type TodayState,
} from './today';
import { upNext, useUpNextInputs } from './use-up-next';

/** An exercise on Today's card, and how far the workout has got with it. */
export type HeroExercise = { id: string; name: string; muscle: Muscle; step: Step };

/** Today's workout card. */
export type Hero = {
  state: TodayState;
  label: string;
  name: string;
  reason?: string;
  meta?: string;
  /** A running workout's start, for its clock before `meta`. */
  startedAt?: number;
  /** The share of a running workout's sets done. */
  progress?: number;
  /** Today's target on the first lift, or the best set a finished workout beat. */
  best?: { caption: string; value: string; gain: string | null; record: boolean };
  worked: WorkedMuscle[];
  exercises: HeroExercise[];
  /** The running or finished workout the card is about. */
  workoutId?: string;
};

/** What Today shows under the card: `sections` in order, each holding something. */
export type TodayMore = {
  sections: TodaySection[];
  /** The workout to start, an exercise a row: what it asks today and what it did last time. */
  plan?: {
    sets: string;
    equipment?: string;
    /** `name` with its equipment, which the tile's figure goes by. */
    rows: { key: string; id: string; name: string; muscle: Muscle; target: string | null; last: string | null }[];
  };
  /** What a finished workout did past the one before it, from that one's day. */
  since?: { day?: string; rows: { exercise_id: string; name: string; set: string; gain: string }[] };
  /** The next planned days. */
  next?: { day: number; template: TemplateSummary; muscles: string }[];
  /** Muscles still recovering, soonest ready first, then those trained lately that are ready. */
  recovery?: { recovering: { muscle: Muscle; ready: { text: string; spoken: string } }[]; ready: Muscle[] };
  /** This week's new bests, the latest an exercise. */
  bests?: { exercise_id: string; name: string; day: string; set: string }[];
  /** Templates other than the card's, best for today first. */
  others?: { template: TemplateSummary; muscles: string; last?: string }[];
};

/** Muscles Recovery names; full-body work and cardio aren't one. */
const named = (muscle: Muscle) => muscle !== 'full_body' && muscle !== 'cardio';

/**
 * Everything Today shows about training: its card, this week, what's under the card, and what Start
 * begins. Each is undefined until known. `paused` holds what's only for starting, while Today isn't in
 * view.
 */
export function useToday(now: number, today: number, paused: boolean) {
  const settings = useSettings();
  const active = useActiveWorkout();
  const inputs = useUpNextInputs(today, paused);
  const pick = inputs && upNext(inputs, now, today);
  const last = useQuery(getLastWorkout, [], { tables: ['workout'] });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'] });
  const trained = useQuery((db) => getTrainingDays(db, startOfWeek(today)), [today], { tables: ['workout'] });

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
  const ready = state === 'ready';
  const records = useQuery(
    (db) => (ready ? listRecordsSince(db, startOfWeek(today)) : Promise.resolve(null)),
    [ready, today],
    { tables: workoutTables, paused },
  );
  const log = inputs?.log;
  // Found an hour at a time, so worked out once a minute rather than at every render.
  const restTimes = useMemo(() => log && restedAt(log, now), [log, now]);

  const week =
    trained && plannedDays
      ? { days: weekDays(today, trained, plannedDays), count: weekCount(trained.length, plannedDays.size) }
      : undefined;

  const targetOf = (exercise: PlannedExercise) => {
    const past = sessions?.get(exercise.id);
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

  const hero = ((): Hero | undefined => {
    if (!settings || state === undefined) return undefined;
    const unit = settings.unit;
    const nextName = pick?.template?.name ?? pick?.plan?.name;

    if (state === 'progress' || state === 'done') {
      if (!detail || (state === 'done' && (!summary || pick === undefined))) return undefined;
      const steps = exerciseSteps(detail.exercises);
      const exercises = detail.exercises.map((entry, i) => ({
        id: entry.exercise_id,
        name: entry.exercise.name,
        muscle: entry.exercise.muscle,
        step: steps[i],
      }));
      const work = (done: boolean) =>
        plannedWork(
          detail.exercises.map((entry) => ({
            name: entry.exercise.name,
            muscle: entry.exercise.muscle,
            sets: entry.sets.filter((set) => set.tag !== 'warmup' && (!done || set.completed_at != null)).length,
          })),
        );

      if (state === 'progress') {
        const next = nextSet(detail.exercises);
        const { done, total } = setProgress(detail.exercises);
        return {
          state,
          label: 'In Progress',
          name: detail.name,
          reason: next ? `${withoutEquipment(next.name)} · ${next.set}` : undefined,
          meta: `${done} of ${total} sets`,
          startedAt: detail.started_at,
          progress: total > 0 ? done / total : 0,
          worked: work(false),
          exercises,
          workoutId: detail.id,
        };
      }

      const record = summary!.records[0];
      return {
        state,
        label: 'Done Today',
        name: summary!.name,
        reason: doneLine(summary!.seconds, summary!.set_count, summary!.volume_kg, unit),
        meta: nextName ? `${pick?.daysAway != null ? plannedDay(pick.daysAway, today) : 'Up Next'} · ${nextName}` : undefined,
        best: record && {
          caption: `New Best · ${withoutEquipment(record.name)}`,
          value: formatSetWithUnit(record.set, record.kind, record.unit ?? unit),
          gain: null,
          record: true,
        },
        worked: work(true),
        exercises,
        workoutId: detail.id,
      };
    }

    if (pick === undefined || !toStart) return undefined;

    if (state === 'rest') {
      if (!log) return undefined;
      const tired = recovering(log, now);
      return {
        state,
        label: 'Rest Day',
        name: 'Recover',
        reason: recoveringNote(tired),
        meta: nextName && pick?.daysAway != null ? `${plannedDay(pick.daysAway, today)} · ${nextName}` : undefined,
        worked: recoveringWork(tired),
        exercises: toStart.map((exercise) => ({ ...exercise, step: 'next' as const })),
      };
    }

    if (seconds === undefined || sessions === undefined) return undefined;
    // The target is for the first lift done before.
    const lift = toStart.find((exercise) => (sessions?.get(exercise.id)?.length ?? 0) > 0);
    const liftUnit = lift?.unit ?? unit;
    const target = lift ? targetOf(lift) : null;
    return {
      state,
      label: state === 'back' ? 'Welcome Back' : state === 'first' ? 'Your First Workout' : 'Up Next',
      name: nextName ?? 'Empty Workout',
      reason: state === 'back' && target?.why === 'Ease back' ? 'Lighter loads to ease back in' : pick?.reason,
      meta: workoutSize(
        toStart.length,
        toStart.reduce((sum, exercise) => sum + exercise.sets, 0),
        seconds,
      ),
      best:
        lift && target
          ? {
              caption: withoutEquipment(lift.name),
              value: formatSetWithUnit(target, lift.kind, liftUnit),
              gain: targetGain(target, sessions!.get(lift.id)![0].sets, liftUnit),
              record: false,
            }
          : undefined,
      worked: plannedWork(toStart),
      exercises: toStart.map((exercise, i) => ({ ...exercise, step: i === 0 ? ('current' as const) : ('next' as const) })),
    };
  })();

  // Everything under the card at once, so nothing below shifts as each part arrives.
  const more = ((): TodayMore | undefined => {
    if (!settings || state === undefined || !inputs || !log || !restTimes) return undefined;
    const unit = settings.unit;
    const wanted = todaySections[state];
    const more: TodayMore = { sections: [] };

    if (wanted.includes('plan')) {
      if (!toStart || sessions === undefined) return undefined;
      if (toStart.length > 0) {
        const sets = toStart.reduce((sum, exercise) => sum + exercise.sets, 0);
        more.plan = {
          sets: `${sets} ${sets === 1 ? 'set' : 'sets'}`,
          equipment: planEquipment(toStart),
          rows: toStart.map((exercise, i) => {
            const shown = exercise.unit ?? unit;
            const lastTime = sessions?.get(exercise.id)?.[0];
            return {
              key: `${exercise.id}-${i}`,
              id: exercise.id,
              name: exercise.name,
              muscle: exercise.muscle,
              target: planTarget(exercise.sets, targetOf(exercise), exercise.kind, shown),
              last: lastTime ? lastSets(lastTime.sets, exercise.kind, shown) : null,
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
      const next = nextPlanned(inputs.schedule, today, 2).flatMap(({ day, templateId }) => {
        const template = inputs.templates.find((t) => t.id === templateId);
        return template ? [{ day, template, muscles: templateMuscles(inputs.work, template.id, 3) }] : [];
      });
      if (next.length > 0) more.next = next;
    }

    if (wanted.includes('recovery')) {
      const waiting = restTimes.filter((m) => named(m.muscle)).map((m) => ({ muscle: m.muscle, ready: readyLabel(m.at, now) }));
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
      // The template the card is about isn't another; a rest day's card is about none.
      const shown = state === 'done' ? detail?.template_id : state === 'rest' ? null : pick?.template?.id;
      if (state === 'done' && !detail) return undefined;
      const others = rankTemplates({ ...inputs, now })
        .filter((template) => template.id !== shown)
        .map((template) => {
          const done = inputs.lastDone.get(template.id);
          return { template, muscles: templateMuscles(inputs.work, template.id, 2), last: done ? daysAgo(done, today) : undefined };
        });
      if (others.length > 0) more.others = others;
    }

    more.sections = wanted.filter((section) => more[section] !== undefined);
    return more;
  })();

  return { hero, pick, week, more };
}
