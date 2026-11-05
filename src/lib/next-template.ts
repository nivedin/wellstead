const RECENT = 28 * 86_400_000;

/**
 * The template you're due for in your rotation: of the templates done or created in the last four
 * weeks, the one done longest ago (one never done comes first). Ties, and a quiet month, go to the
 * first in order. `templates` is in deck order; `lastDone` maps a template to its latest workout.
 */
export function nextTemplate<T extends { id: string; created_at: number }>(
  templates: T[],
  lastDone: Map<string, number>,
  now: number,
): T | null {
  const active = templates.filter((t) => Math.max(lastDone.get(t.id) ?? 0, t.created_at) > now - RECENT);
  let next: T | null = null;
  for (const t of active) {
    if (!next || (lastDone.get(t.id) ?? 0) < (lastDone.get(next.id) ?? 0)) next = t;
  }
  return next ?? templates[0] ?? null;
}
