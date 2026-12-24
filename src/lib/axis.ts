const MULTIPLES = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * A chart's axis values, from 0 up in `lines` round steps that fit `highest`: 0, 30, 60, 90, 120.
 * Each is rounded to the step's own precision, so 0.6 never reads 0.6000000000000001.
 */
export function axisTicks(highest: number, lines = 4): number[] {
  if (!(highest > 0)) return Array.from({ length: lines + 1 }, (_, i) => i);
  const rough = (highest * 1.08) / lines;
  const exponent = Math.floor(Math.log10(rough));
  const power = 10 ** exponent;
  const multiple = MULTIPLES.find((m) => m * power >= rough) ?? 10;
  // A step has one more decimal than its power of ten at most: 1.5 × 0.1 is 0.15.
  const decimals = Math.max(0, 1 - exponent);
  const exact = (value: number) => Number(value.toFixed(decimals));
  const step = exact(multiple * power);
  return Array.from({ length: lines + 1 }, (_, i) => exact(step * i));
}

/**
 * Round values for an axis that needn't start at 0, from below `low` to above `high` in `lines`
 * equal steps: 75, 85, 95 for values from 76 to 94. A flat line gets a step either side of it.
 */
export function rangeTicks(low: number, high: number, lines = 2): number[] {
  if (!(high >= low)) return [];
  if (high === low) {
    // Room either side of a flat line.
    const pad = Math.max(Math.abs(high) * 0.04, 0.5);
    low -= pad;
    high += pad;
  }
  let exponent = Math.floor(Math.log10((high - low) / lines));
  for (let tries = 0; tries < 4; tries++, exponent++) {
    const power = 10 ** exponent;
    const decimals = Math.max(0, 1 - exponent);
    const exact = (value: number) => Number(value.toFixed(decimals));
    for (const multiple of MULTIPLES) {
      const step = exact(multiple * power);
      const bottom = exact(Math.floor(low / step) * step);
      if (step > 0 && bottom + step * lines >= high) {
        return Array.from({ length: lines + 1 }, (_, i) => exact(bottom + step * i));
      }
    }
  }
  return [low, high];
}
