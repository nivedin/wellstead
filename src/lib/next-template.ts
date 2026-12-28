import { addDays, startOfDay } from './days';

const RECENT = 28 * 86_400_000;

/** The templates in your rotation: done or created in the last four weeks. */
export function activeTemplates<T extends { id: string; created_at: number }>(
  templates: T[],
  lastDone: Map<string, number>,
  now: number,
): T[] {
  return templates.filter((t) => Math.max(lastDone.get(t.id) ?? 0, t.created_at) > now - RECENT);
}

/** The one whose turn it is where they're done one after another: the longest undone, and before that any that never was. */
export const nextInTurn = <T extends { id: string }>(templates: T[], lastDone: Map<string, number>): T | undefined =>
  [...templates].sort((a, b) => (lastDone.get(a.id) ?? 0) - (lastDone.get(b.id) ?? 0))[0];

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

/** A planned day as Up Next names it: "Today", "Tomorrow" or the weekday. */
export function plannedDay(daysAway: number, today: number): string {
  if (daysAway === 0) return 'Today';
  if (daysAway === 1) return 'Tomorrow';
  return new Date(addDays(today, daysAway)).toLocaleDateString(undefined, { weekday: 'long' });
}

/**
 * What's next after a workout, in a line: "Tomorrow · Push A", or "Rest tomorrow · Push A on Saturday".
 * A recommendation has no day, so it's "Up Next · Push A".
 */
export function nextLine(name: string, daysAway: number | undefined, today: number): string {
  if (daysAway === undefined) return `Up Next · ${name}`;
  if (daysAway > 1) return `Rest tomorrow · ${name} on ${plannedDay(daysAway, today)}`;
  return `${plannedDay(daysAway, today)} · ${name}`;
}

/** The next `count` planned days after `today`, within a week: each day's local midnight and its template. */
export function nextPlanned(schedule: Map<number, string>, today: number, count: number): { day: number; templateId: string }[] {
  const days: { day: number; templateId: string }[] = [];
  for (let ahead = 1; ahead <= 7 && days.length < count; ahead++) {
    const day = addDays(today, ahead);
    const templateId = schedule.get(new Date(day).getDay());
    if (templateId) days.push({ day, templateId });
  }
  return days;
}
