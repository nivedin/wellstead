import { scoreSql } from './score';
import type { Db, Muscle } from './types';

/** A lift's best set in each workout, by estimated 1RM in kg, oldest first. */
export type Lift = {
  exercise_id: string;
  name: string;
  muscle: Muscle;
  sessions: { at: number; e1rm: number }[];
  /** Its best since `recentSince` beat every set before then. Never on a first time. */
  newBest: boolean;
};

const done = `w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND we.deleted_at IS NULL
  AND ws.deleted_at IS NULL AND ws.completed_at IS NOT NULL`;

type Session = { exercise_id: string; name: string; muscle: Muscle; at: number; position: number; e1rm: number };

const averagePosition = (sessions: Session[]) => sessions.reduce((sum, s) => sum + s.position, 0) / sessions.length;

/**
 * The lifts to follow: weighted exercises done in two workouts or more since `since`. The ones done
 * earliest in a workout come first, as the main lifts lead one, then the ones done most.
 */
export async function listLifts(db: Db, since: number, recentSince: number, count = 4): Promise<Lift[]> {
  const rows = await db.getAllAsync<Session>(
    `SELECT e.id AS exercise_id, e.name, e.muscle, w.started_at AS at, MIN(we.position) AS position, MAX(${scoreSql}) AS e1rm
     FROM workout_set ws
     JOIN workout_exercise we ON we.id = ws.workout_exercise_id
     JOIN workout w ON w.id = we.workout_id
     JOIN exercise e ON e.id = we.exercise_id
     WHERE e.kind = 'weight_reps' AND e.deleted_at IS NULL AND w.started_at >= ? AND ${done}
     GROUP BY e.id, w.id
     HAVING e1rm > 0
     ORDER BY w.started_at`,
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
    const { exercise_id, name, muscle } = sessions[0];
    const recent = Math.max(0, ...sessions.filter((s) => s.at >= recentSince).map((s) => s.e1rm));
    const before = bestBefore.get(exercise_id) ?? 0;
    return {
      exercise_id,
      name,
      muscle,
      sessions: sessions.map(({ at, e1rm }) => ({ at, e1rm })),
      newBest: before > 0 && recent > before,
    };
  });
}
