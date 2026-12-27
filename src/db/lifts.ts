import { scoreSql } from './score';
import type { Db, Muscle, Unit } from './types';

/** A workout's best set of a lift, and the 1RM it's estimated to be, in kg. */
export type LiftSession = { at: number; e1rm: number; weight_kg: number; reps: number };

/** A lift's best set in each workout, oldest first. */
export type Lift = {
  exercise_id: string;
  name: string;
  muscle: Muscle;
  /** The one it's shown in, where that isn't the app's. */
  unit: Unit | null;
  sessions: LiftSession[];
  /** Its best since `recentSince` beat every set before then. Never on a first time. */
  newBest: boolean;
};

const done = `w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
  AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL`;

type Session = Pick<Lift, 'exercise_id' | 'name' | 'muscle' | 'unit'> & LiftSession & { position: number };

const averagePosition = (sessions: Session[]) => sessions.reduce((sum, s) => sum + s.position, 0) / sessions.length;

/**
 * The lifts to follow: weighted exercises done in two workouts or more since `since`. The ones done
 * earliest in a workout come first, as the main lifts lead one, then the ones done most.
 */
export async function listLifts(db: Db, since: number, recentSince: number, count = 4): Promise<Lift[]> {
  const rows = await db.getAllAsync<Session>(
    `SELECT * FROM (
       SELECT e.id AS exercise_id, e.name, e.muscle, e.unit, w.started_at AS at, ws.weight_kg, ws.reps, ${scoreSql} AS e1rm,
         MIN(we.position) OVER (PARTITION BY e.id, w.id) AS position,
         ROW_NUMBER() OVER (PARTITION BY e.id, w.id ORDER BY ${scoreSql} DESC, we.position, ws.position) AS place
       FROM workout_set ws
       JOIN workout_exercise we ON we.id = ws.workout_exercise_id
       JOIN workout w ON w.id = we.workout_id
       JOIN exercise e ON e.id = we.exercise_id
       WHERE e.kind = 'weight_reps' AND e.deleted_at IS NULL AND w.started_at >= ? AND ${done}
     )
     WHERE place = 1 AND e1rm > 0
     ORDER BY at`,
    since,
  );
  const byExercise = new Map<string, Session[]>();
  for (const row of rows) byExercise.set(row.exercise_id, [...(byExercise.get(row.exercise_id) ?? []), row]);
  const chosen = [...byExercise.values()]
    .filter((sessions) => sessions.length >= 2)
    .sort((a, b) => averagePosition(a) - averagePosition(b) || b.length - a.length)
    .slice(0, count);
  if (chosen.length === 0) return [];

  const ids = chosen.map(([first]) => first.exercise_id);
  const earlier = await db.getAllAsync<{ exercise_id: string; best: number }>(
    `SELECT we.exercise_id, MAX(${scoreSql}) AS best
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE we.exercise_id IN (${ids.map(() => '?').join(', ')}) AND w.started_at < ? AND ${done}
     GROUP BY we.exercise_id`,
    ...ids,
    recentSince,
  );
  const bestBefore = new Map(earlier.map((row) => [row.exercise_id, row.best]));

  return chosen.map((sessions) => {
    const { exercise_id, name, muscle, unit } = sessions[0];
    const recent = Math.max(0, ...sessions.filter((s) => s.at >= recentSince).map((s) => s.e1rm));
    const before = bestBefore.get(exercise_id) ?? 0;
    return {
      exercise_id,
      name,
      muscle,
      unit,
      sessions: sessions.map(({ at, e1rm, weight_kg, reps }) => ({ at, e1rm, weight_kg, reps })),
      newBest: before > 0 && recent > before,
    };
  });
}
