import type { WorkoutSummary } from '@/db/workouts';

import { withoutEquipment } from '../labels';

/** A line of History: its heading, a month, or a workout done in it. */
export type HistoryItem =
  | { type: 'title' }
  | { type: 'month'; key: string; title: string; count: number; first: boolean }
  | { type: 'workout'; workout: WorkoutSummary };

/** History as it's listed: workouts by month, both newest first. A month of another year says which. */
export function historyItems(history: WorkoutSummary[], now: number): HistoryItem[] {
  if (history.length === 0) return [];
  const year = new Date(now).getFullYear();
  const items: HistoryItem[] = [{ type: 'title' }];
  let month = { type: 'month' as const, key: '', title: '', count: 0, first: true };
  for (const workout of history) {
    const at = new Date(workout.started_at);
    const key = `${at.getFullYear()}-${at.getMonth()}`;
    if (month.key !== key) {
      const title = at.toLocaleDateString(undefined, { month: 'long', ...(at.getFullYear() !== year && { year: 'numeric' }) });
      month = { type: 'month', key, title, count: 0, first: items.length === 1 };
      items.push(month);
    }
    month.count++;
    items.push({ type: 'workout', workout });
  }
  return items;
}

/** How many lines what's said takes with room for so many characters in each, whole where it fits on one. */
function linesOf(said: string[], room: number): number {
  let [lines, at] = [1, 0];
  for (const text of said) {
    if (text.length > room) lines += Math.floor((at + text.length) / room);
    else if (at + text.length > room) lines++;
    at = at + text.length > room ? (text.length > room ? (at + text.length) % room : text.length + 1) : at + text.length + 1;
  }
  return lines;
}

/**
 * What a workout held: "4 × Squat, 3 × Romanian Deadlift, 3 × Leg Press +1". An exercise goes on the next line rather
 * than being cut in two, and fewer are named where they'd take more than two, with room for so many characters in each.
 */
export function didNames(exercises: { name: string; set_count: number }[], room: number, count = 3): string {
  const more = exercises.length - count;
  const said = exercises.slice(0, count).map(({ name, set_count }, i) => {
    const last = i === Math.min(count, exercises.length) - 1;
    const text = `${set_count} × ${withoutEquipment(name)}${last ? (more > 0 ? ` +${more}` : '') : ','}`;
    return text.length <= room ? text.replace(/ /g, '\u00a0').replace(/-/g, '\u2011') : text;
  });
  return linesOf(said, room) > 2 && said.length > 1 ? didNames(exercises, room, said.length - 1) : said.join(' ');
}
