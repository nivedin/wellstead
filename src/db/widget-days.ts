import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import { withoutEquipment } from '@/lib/labels';
import { nextPlanned, plannedDay } from '@/lib/next-template';
import { endsBreak, suggestTarget } from '@/lib/progression';
import { recovering } from '@/lib/recommend';
import { formatSetWithUnit } from '@/lib/set-format';
import { workoutShown, type Lift, type Plate, type Shown } from '@/lib/shown';
import { barLoad, streakHeadline } from '@/lib/streak';
import { workGlow } from '@/lib/tabs/under';
import { firstNames, recoveringWork, weekDays, type WeekDay } from '@/lib/today';
import { upNext, type UpNextInputs } from '@/lib/up-next';
import {
  whyNext,
  widgetMinutes,
  type TodayFace,
  type WeekFace,
  type WidgetDay,
} from '@/lib/widget-data';

import {
  getExercisesInOrder,
  getMuscleLog,
  getSessionsByExercise,
  getTemplateExercises,
  getTemplateWork,
  type PlannedExercise,
} from './recommend';
import { getSchedule } from './schedule';
import { getSettings, type Settings } from './settings';
import { getStreak, getWeekDays } from './streak';
import { lastDoneByTemplate, listTemplates } from './templates';
import type { Db } from './types';
import { getLastTemplateSeconds, getLastWorkout, getWorkoutDetail } from './workouts';

/** How many days ahead the widgets are told of, should the app stay shut. */
const DAYS = 14;

async function getUpNextInputs(db: Db, today: number, settings: Settings): Promise<UpNextInputs> {
  return {
    goal: settings.training_goal,
    choice: settings.today_choice,
    templates: await listTemplates(db),
    lastDone: await lastDoneByTemplate(db),
    schedule: await getSchedule(db),
    log: await getMuscleLog(db, addDays(today, -28)),
    work: await getTemplateWork(db),
    last: await getLastWorkout(db),
  };
}

/** A workout to come, as it's told of outside the app. */
export type WorkoutAhead = {
  /** How long it took last time. */
  took?: string;
  /** What each lift asks: "80 kg × 5", or before it's been done "3 sets". */
  lifts: Lift[];
  body: Shown;
};

/** `exercises` as they're to be done at `at`. */
async function workoutAhead(
  db: Db,
  exercises: PlannedExercise[],
  seconds: number | null,
  at: number,
  { settings, last }: { settings: Settings; last: number | null },
): Promise<WorkoutAhead> {
  const sessions = await getSessionsByExercise(db, exercises.map((e) => e.id), null);
  return {
    took: seconds ? widgetMinutes(seconds) : undefined,
    lifts: exercises.map((exercise) => {
      const unit = exercise.unit ?? settings.unit;
      const target = suggestTarget({
        sessions: sessions.get(exercise.id) ?? [],
        exercise,
        goal: settings.training_goal,
        unit,
        now: at,
        afterBreak: endsBreak(last, startOfDay(at)),
      });
      const sets = exercise.sets > 0 ? `${exercise.sets} ${exercise.sets === 1 ? 'set' : 'sets'}` : '';
      return { name: withoutEquipment(exercise.name), load: target ? formatSetWithUnit(target, exercise.kind, unit) : sets };
    }),
    body: workoutShown(exercises),
  };
}

/** A template's workout as it's to be done at `at`. */
export async function getTemplateAhead(db: Db, id: string, at: number): Promise<WorkoutAhead> {
  const known = { settings: await getSettings(db), last: (await getLastWorkout(db))?.started_at ?? null };
  return workoutAhead(db, await getTemplateExercises(db, id), await getLastTemplateSeconds(db, id), at, known);
}

const plates: Record<WeekDay, Plate> = {
  done: 'done',
  today: 'open',
  next: 'open',
  none: 'open',
  rest: 'rest',
  restToday: 'rest',
  restNext: 'rest',
};

/** The next two weeks as the widgets tell them, from what the plan has and what's been done by now. */
export async function getWidgetDays(db: Db, now: number): Promise<WidgetDay[]> {
  const today = startOfDay(now);
  const settings = await getSettings(db);
  const inputs = await getUpNextInputs(db, today, settings);
  const { schedule, templates, last, log } = inputs;
  const known = { settings, last: last?.started_at ?? null };
  const pick = upNext(inputs, now, today);

  // The plan, without the days of a template that's gone.
  const plan = new Map([...schedule].filter(([, id]) => templates.some((t) => t.id === id)));
  const planned = new Set(plan.keys());
  const nameOf = (id: string) => templates.find((t) => t.id === id)!.name;
  const dayOf = (day: number) => new Date(day).getDay();

  // Each workout is worked out once, for the first day it's told of.
  const ahead = new Map<string, WorkoutAhead>();
  const aheadOf = async (id: string, day: number) => {
    const had = ahead.get(id);
    if (had) return had;
    const made = await workoutAhead(
      db,
      await getTemplateExercises(db, id),
      await getLastTemplateSeconds(db, id),
      Math.max(now, day),
      known,
    );
    ahead.set(id, made);
    return made;
  };
  const picked = pick?.plan
    ? await workoutAhead(db, await getExercisesInOrder(db, pick.plan.exercise_ids), null, now, known)
    : pick?.template
      ? await aheadOf(pick.template.id, today)
      : { lifts: [], body: workoutShown([]) };

  const told = (when: string, name: string, { took, lifts, body }: WorkoutAhead) => ({
    when,
    label: took ? `${when} · ${took}` : when,
    name,
    line: lifts.length > 0 ? firstNames(lifts.map((lift) => lift.name), 2, 34) : undefined,
    lifts,
    picture: body,
  });
  const resting = (when: string, at: number) => {
    const worked = recoveringWork(recovering(log, at));
    return { when, label: when, name: 'Rest Day', lifts: [], picture: { of: 'seat', glow: workGlow(worked, []) } as Shown };
  };
  /** What's planned after `day`, tomorrow's a rest day or not. */
  const after = (day: number) => {
    const [next] = nextPlanned(plan, day, 1);
    const away = Math.round((next.day - day) / 86_400_000);
    return { id: next.templateId, day: next.day, name: nameOf(next.templateId), when: plannedDay(away, day), tomorrow: away === 1 };
  };

  // What's been done today, if anything.
  const detail = last && last.started_at >= today ? await getWorkoutDetail(db, last.id) : null;
  const done = detail && { name: detail.name, took: widgetMinutes(((detail.ended_at ?? now) - detail.started_at) / 1000) };

  const faceOf = async (day: number): Promise<TodayFace> => {
    const first = day === today;
    if (first && done) {
      if (planned.size === 0) return { ...told('Up Next', pick?.template?.name ?? pick?.plan?.name ?? 'Empty Workout', picked), done };
      const next = after(day);
      if (next.tomorrow) return { ...told('Tomorrow', next.name, await aheadOf(next.id, next.day)), done };
      const { lifts } = await aheadOf(next.id, next.day);
      return { ...resting('Tomorrow', addDays(day, 1)), line: `${next.name} on ${next.when}`, done, lifts };
    }
    // Without a plan it's the same recommendation every day, whose reason holds for today.
    if (planned.size === 0 || (first && !pick?.daysAway)) {
      const face = told(planned.size === 0 ? 'Up Next' : 'Today', pick?.template?.name ?? pick?.plan?.name ?? 'Empty Workout', picked);
      const start = pick?.plan
        ? 'dailygoals://start?planned=1'
        : pick?.template
          ? `dailygoals://start?template=${encodeURIComponent(pick.template.id)}`
          : 'dailygoals://start';
      return { ...face, start, then: planned.size === 0 ? (first ? whyNext(pick?.reason) : undefined) : tomorrowOf(day) };
    }
    const id = plan.get(dayOf(day));
    if (!id) {
      const next = after(day);
      const { lifts } = await aheadOf(next.id, next.day);
      return { ...resting('Today', Math.max(now, day)), then: { label: next.when, name: next.name }, lifts };
    }
    return {
      ...told('Today', nameOf(id), await aheadOf(id, day)),
      start: `dailygoals://start?template=${encodeURIComponent(id)}`,
      then: tomorrowOf(day),
    };
  };
  const tomorrowOf = (day: number) => {
    const next = after(day);
    return { label: 'Tomorrow', name: next.tomorrow ? next.name : 'Rest Day' };
  };

  const thisWeek = startOfWeek(today);
  const workouts = await getWeekDays(db, thisWeek);
  const weekOf = async (day: number): Promise<WeekFace> => {
    const start = startOfWeek(day);
    // One to come has nothing done yet, and the same plan.
    const did = start === thisWeek ? workouts : workouts.map(() => null);
    const trained = did.flatMap((workout, i) => (workout ? [i] : []));
    const days = weekDays(day, trained, planned);
    const next = days.findIndex((d) => d === 'today' || d === 'next');
    const id = next >= 0 && planned.size > 0 ? plan.get(dayOf(addDays(start, next))) : undefined;
    const [soon] = planned.size > 0 ? nextPlanned(plan, day, 1) : [];
    const shown = id ?? soon?.templateId;
    return {
      start,
      count: trained.length,
      of: planned.size,
      days: days.map((d, i) => {
        const template = plan.get(dayOf(addDays(start, i)));
        const rest = plates[d] === 'rest';
        return {
          plate: plates[d],
          faint: d === 'restNext' || d === 'none',
          name: did[i]?.name ?? (rest ? 'Rest' : d !== 'none' && template ? nameOf(template) : ''),
        };
      }),
      today: Math.round((day - start) / 86_400_000),
      next: id ? next : -1,
      picture: shown ? (await aheadOf(shown, day)).body : picked.body,
    };
  };

  const days: WidgetDay[] = [];
  let streak: WidgetDay['streak'] | undefined;
  for (let i = 0; i < DAYS; i++) {
    const day = addDays(today, i);
    // It only changes with a new week.
    if (!streak || startOfWeek(day) === day) {
      const reached = await getStreak(db, Math.max(now, day));
      const { number, unit, line } = streakHeadline(reached);
      streak = { number, unit, line, whole: reached.complete, picture: { of: 'bar', load: barLoad(reached) } };
    }
    days.push({ day, today: await faceOf(day), week: await weekOf(day), streak });
  }
  return days;
}
