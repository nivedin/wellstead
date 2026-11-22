type TimedWorkout = {
  started_at: number;
  ended_at: number | null;
  exercises: {
    id: string;
    superset_id: string | null;
    sets: { completed_at: number | null; deleted_at: number | null }[];
  }[];
};

/** How long an exercise took, in seconds, and the stretch of the workout it took it in, from `start` to `end`. */
export type ExerciseTime = { seconds: number; start: number; end: number };

/**
 * How long each exercise of a workout took, and when, keyed by its entry's id. A done set takes the
 * time since the done set before it, or since the start for the first, so all exercises add up to
 * the last check; an exercise runs from where its first set's share began to its last check, even
 * when others were done in between. A superset's exercises then share their group's time evenly and
 * its whole stretch, since they were done in turn. A set checked at or after the end carries no
 * time: that's how a set added after the finish, an import's sets and the sets an old migration
 * filled in are stamped. Exercises that took no time are left out, and so is everything when a
 * finished workout's checks fall at fewer than two moments. A running workout needs only one: its
 * first set counts from the start.
 */
export function exerciseTimes(workout: TimedWorkout): Map<string, ExerciseTime> {
  const end = workout.ended_at ?? Infinity;
  const checks = workout.exercises
    .flatMap((entry) =>
      entry.sets
        .filter((set) => set.completed_at != null && set.deleted_at == null && set.completed_at < end)
        .map((set) => ({ id: entry.id, at: Math.max(set.completed_at!, workout.started_at) })),
    )
    .sort((a, b) => a.at - b.at);

  const times = new Map<string, ExerciseTime>();
  if (new Set(checks.map((check) => check.at)).size < (workout.ended_at == null ? 1 : 2)) return times;

  const shares = new Map<string, ExerciseTime>();
  let previous = workout.started_at;
  for (const check of checks) {
    const share = shares.get(check.id);
    const seconds = (check.at - previous) / 1000;
    if (share) {
      share.seconds += seconds;
      share.end = check.at;
    } else {
      shares.set(check.id, { seconds, start: previous, end: check.at });
    }
    previous = check.at;
  }

  const groups = new Map<string, { ids: string[]; shares: ExerciseTime[] }>();
  for (const entry of workout.exercises) {
    const share = shares.get(entry.id);
    if (!share) continue;
    const key = entry.superset_id ?? entry.id;
    const group = groups.get(key) ?? { ids: [], shares: [] };
    group.ids.push(entry.id);
    group.shares.push(share);
    groups.set(key, group);
  }
  for (const { ids, shares: group } of groups.values()) {
    const seconds = group.reduce((sum, share) => sum + share.seconds, 0) / ids.length;
    if (seconds <= 0) continue;
    const time = {
      seconds,
      start: Math.min(...group.map((share) => share.start)),
      end: Math.max(...group.map((share) => share.end)),
    };
    for (const id of ids) times.set(id, time);
  }
  return times;
}
