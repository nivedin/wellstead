import { addDays, startOfDay } from './days';

const RECENT = 28 * 86_400_000;

/**
 * The template you're due for in your rotation: of the templates done or created in the last four
 * weeks, the one done longest ago (one never done comes first). Ties, and a quiet month, go to the
 * first in order. `templates` is in list order; `lastDone` maps a template to its latest workout.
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

/**
 * What the weekly schedule has next: today's template until it's done today, then the next planned
 * day's. `schedule` maps a weekday (0 is Sunday) to a template id. Null without a plan.
 */
export function plannedTemplate<T extends { id: string }>(
  templates: T[],
  schedule: Map<number, string>,
  lastDone: Map<string, number>,
  now: number,
): { template: T; daysAway: number } | null {
  const today = startOfDay(now);
  for (let daysAway = 0; daysAway <= 7; daysAway++) {
    const weekday = new Date(addDays(today, daysAway)).getDay();
    const template = templates.find((t) => t.id === schedule.get(weekday));
    if (!template) continue;
    if (daysAway === 0 && (lastDone.get(template.id) ?? 0) >= today) continue;
    return { template, daysAway };
  }
  return null;
}
