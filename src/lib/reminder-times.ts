import { addDays, startOfDay } from './days';

const GAP = 2 * 3_600_000;
const FIRST_HOUR = 9;
const LAST_HOUR = 21;

function atHour(at: number, hour: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime();
}

/** Only daytime counts toward a gap: before 9:00 it starts at 9:00, after 21:00 the next morning. */
function daytime(at: number): number {
  if (at < atHour(at, FIRST_HOUR)) return atHour(at, FIRST_HOUR);
  if (at >= atHour(at, LAST_HOUR)) return atHour(addDays(startOfDay(at), 1), FIRST_HOUR);
  return at;
}

/**
 * When to remind about water: after every 2 daytime hours without a drink, from the last one,
 * through the end of tomorrow. With today's goal met, the gaps start again tomorrow morning.
 * None before the first drink is ever logged.
 */
export function waterReminderTimes(lastDrinkAt: number | null, now: number, goalMet: boolean): number[] {
  if (lastDrinkAt === null) return [];
  const end = atHour(addDays(startOfDay(now), 1), LAST_HOUR);
  const tomorrowMorning = atHour(addDays(startOfDay(now), 1), FIRST_HOUR);
  const times: number[] = [];
  let from = daytime(goalMet ? Math.max(lastDrinkAt, tomorrowMorning) : lastDrinkAt);
  while (from + GAP <= end) {
    let at = from + GAP;
    // A gap still open at 21:00 carries over: the rest of it counts from 9:00.
    if (at > atHour(from, LAST_HOUR))
      at = atHour(addDays(startOfDay(from), 1), FIRST_HOUR) + (at - atHour(from, LAST_HOUR));
    if (at > end) break;
    if (at > now) times.push(at);
    from = at;
  }
  return times;
}
