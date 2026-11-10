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
