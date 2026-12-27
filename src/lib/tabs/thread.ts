export type Point = { at: number; value: number };
/** A line's points where they stand in its box, oldest first, and the curve through them. */
export type Thread = { path: string; at: { x: number; y: number }[] };

/** Room for its first and last points, for what it started at over it, and under it. */
const LEFT = 5;
const RIGHT = 11;
const OVER = 26;
const UNDER = 14;

/** Points placed by their days from the first to the last, over what they span; `least` of their size at least, so a small change is drawn as one. */
export function threadOf(points: Point[], width: number, height: number, least: number): Thread {
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const span = Math.max(high - low, ((low + high) / 2) * least) || 1;
  const foot = (low + high - span) / 2;
  const first = points[0].at;
  const time = points[points.length - 1].at - first;
  const at = points.map((p) => ({
    x: LEFT + (time > 0 ? (p.at - first) / time : 1) * (width - LEFT - RIGHT),
    y: OVER + (1 - (p.value - foot) / span) * (height - OVER - UNDER),
  }));
  const path = at
    .map(({ x, y }, i) => {
      if (i === 0) return `M ${x} ${y}`;
      const from = at[i - 1];
      const middle = (from.x + x) / 2;
      return `C ${middle} ${from.y} ${middle} ${y} ${x} ${y}`;
    })
    .join(' ');
  return { path, at };
}

/** The point a finger is on. */
export const nearest = (at: Thread['at'], x: number): number =>
  at.reduce((best, point, i) => (Math.abs(point.x - x) < Math.abs(at[best].x - x) ? i : best), 0);

/** How wide what it started at is, about: nothing of the line is under it. */
const SAID = 46;
/** Where what it started at has its foot: clear of the line. */
export const startsOver = (at: Thread['at']): number => Math.min(...at.filter(({ x }, i) => i === 0 || x < SAID).map(({ y }) => y)) - 6;
