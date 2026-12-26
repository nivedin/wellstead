export type Point = { at: number; value: number };

/** Room for the bright point at its end, and over and under it. */
const END = 8;
const CLEAR = 5;

/** Where a line's points stand in a box, placed in time from `start` to `end` and over their own range, and the curve through them. */
export function threadOf(points: Point[], start: number, end: number, width: number, height: number) {
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const at = points.map((p) => ({
    x: 1 + (Math.min(1, Math.max(0, (p.at - start) / Math.max(1, end - start))) * (width - 1 - END)),
    y: high === low ? height / 2 : height - CLEAR - ((p.value - low) / (high - low)) * (height - 2 * CLEAR),
  }));
  const path = at
    .map(({ x, y }, i) => {
      if (i === 0) return `M ${x} ${y}`;
      const from = at[i - 1];
      const middle = (from.x + x) / 2;
      return `C ${middle} ${from.y} ${middle} ${y} ${x} ${y}`;
    })
    .join(' ');
  return { path, end: at[at.length - 1] };
}
