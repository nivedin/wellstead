/**
 * `setScore` in SQL, for a set `ws` of an exercise `e`: what ranks one set above another. The two
 * must agree, as records are counted with this and shown with that.
 */
export const scoreSql = `CASE
  WHEN ws.tag = 'warmup' THEN 0
  WHEN e.kind = 'weight_reps' THEN CASE
    WHEN COALESCE(ws.weight_kg, 0) <= 0 OR COALESCE(ws.reps, 0) <= 0 THEN 0
    WHEN ws.reps = 1 THEN ws.weight_kg
    ELSE ws.weight_kg * (1 + ws.reps / 30.0) END
  WHEN e.kind = 'bodyweight_reps' THEN COALESCE(ws.reps, 0) * 10000 + COALESCE(ws.weight_kg, 0)
  ELSE COALESCE(ws.seconds, 0) END`;
