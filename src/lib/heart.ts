import { HEART_MOST, HEART_WINDOW } from './watch-sync';

/** One reading: when, in ms since the epoch, and beats per minute. */
export type HeartSample = [at: number, bpm: number];

/** Readings further apart than this are two stretches on a finished workout's chart, never joined. */
export const CARD_GAP = 60_000;
/** The same on the live line, where readings come every 5 s. */
export const LIVE_GAP = 30_000;

/**
 * Readings fit to keep: whole beats from 1 to 300 (what Health Connect takes), oldest first, one per
 * time, at most `HEART_MOST`. Anything else in `samples` is dropped.
 */
export function cleanHeart(samples: unknown): HeartSample[] {
  if (!Array.isArray(samples)) return [];
  const kept: HeartSample[] = [];
  for (const pair of samples) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const [at, bpm] = pair;
    if (typeof at !== 'number' || typeof bpm !== 'number' || !Number.isFinite(at) || !Number.isFinite(bpm)) continue;
    const beats = Math.round(bpm);
    if (beats >= 1 && beats <= 300) kept.push([at, beats]);
  }
  kept.sort((a, b) => a[0] - b[0]);
  return kept.filter((pair, i) => i === 0 || pair[0] !== kept[i - 1][0]).slice(0, HEART_MOST);
}

/** The readings from `start` to `end`, both included. */
export function clipHeart(samples: HeartSample[], start: number, end: number): HeartSample[] {
  return samples.filter(([at]) => at >= start && at <= end);
}

/** The readings in the live line's window, which ends at the newest. */
export function heartWindow(samples: HeartSample[]): HeartSample[] {
  const newest = samples.at(-1)?.[0];
  return newest === undefined ? [] : samples.filter(([at]) => at >= newest - HEART_WINDOW);
}

/** The mean of the readings, rounded, and the highest and when it was; null without any. */
export function heartSummary(samples: HeartSample[]): { average: number; max: number; maxAt: number } | null {
  if (samples.length === 0) return null;
  let sum = 0;
  let [maxAt, max] = samples[0];
  for (const [at, bpm] of samples) {
    sum += bpm;
    if (bpm > max) [maxAt, max] = [at, bpm];
  }
  return { average: Math.round(sum / samples.length), max, maxAt };
}

/** The readings in unbroken stretches: a new one starts wherever two are more than `gap` apart. */
export function heartRuns(samples: HeartSample[], gap: number): HeartSample[][] {
  const runs: HeartSample[][] = [];
  for (const pair of samples) {
    const run = runs.at(-1);
    if (run && pair[0] - run[run.length - 1][0] <= gap) run.push(pair);
    else runs.push([pair]);
  }
  return runs;
}

/** Whether a chart has a line to draw: two readings in a row at most `gap` apart. */
export const hasHeartLine = (samples: HeartSample[], gap: number) =>
  samples.some((pair, i) => i > 0 && pair[0] - samples[i - 1][0] <= gap);

/** The range a line is drawn on: the readings' own, widened about its middle to at least `least` BPM. */
export function heartScale(samples: HeartSample[], least = 10): { lo: number; hi: number } {
  if (samples.length === 0) return { lo: 0, hi: least };
  let lo = Infinity;
  let hi = -Infinity;
  for (const [, bpm] of samples) {
    lo = Math.min(lo, bpm);
    hi = Math.max(hi, bpm);
  }
  if (hi - lo >= least) return { lo, hi };
  const middle = (lo + hi) / 2;
  return { lo: middle - least / 2, hi: middle + least / 2 };
}

/**
 * A finished workout's chart: its BPM range padded by 10 and rounded to tens, and the round values
 * for its grid, at most three.
 */
export function heartAxis(samples: HeartSample[]): { lo: number; hi: number; grid: number[] } {
  const scale = heartScale(samples);
  const lo = Math.max(0, Math.floor((scale.lo - 10) / 10) * 10);
  const hi = Math.ceil((scale.hi + 10) / 10) * 10;
  for (const step of [10, 20, 30, 40, 50, 60, 80, 100]) {
    const grid: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(v);
    if (grid.length <= 3) return { lo, hi, grid };
  }
  return { lo, hi, grid: [lo, hi] };
}

/** Minutes from a workout's start to mark under its chart, from 0, so there are at most six. */
export function minuteTicks(length: number): number[] {
  const minutes = Math.max(0, length / 60_000);
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 180].find((s) => Math.floor(minutes / s) + 1 <= 6) ?? 360;
  return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step);
}
