import type { Unit } from '@/db/types';

import { addDays, otherYear, startOfDay } from './days';
import { formatWeight } from './units';

type Entry = { kg: number; logged_at: number };

/**
 * What `weightChange` measures, oldest first: the latest of `entries` (newest first) and every weight
 * back to the closest one from at least `days` before it, or to the oldest when none is that old.
 */
export function changeWindow<T extends Entry>(entries: T[], days: number): T[] {
  if (entries.length === 0) return [];
  const cutoff = addDays(startOfDay(entries[0].logged_at), -days + 1);
  const baseline = entries.findIndex((e) => e.logged_at < cutoff);
  return entries.slice(0, baseline === -1 ? entries.length : baseline + 1).toReversed();
}

/** Kilograms gained over the `days` before the latest of `entries` (newest first), or null with fewer than two. */
export function weightChange(entries: Entry[], days: number): number | null {
  const window = changeWindow(entries, days);
  if (window.length < 2) return null;
  return Math.round((window[window.length - 1].kg - window[0].kg) * 100) / 100;
}

/** Days either way that still read as the `days` asked for. */
const ABOUT = 7;

/**
 * What a `changeWindow` is over: "in 30 days", or "since 31 Jul" when the weight it counts from is much older than that,
 * or newer because there's none before it.
 */
export function changeOver(window: Entry[], days: number, today: number): string {
  const [from, to] = [window[0].logged_at, window[window.length - 1].logged_at].map(startOfDay);
  const over = Math.round((to - from) / 86_400_000);
  if (Math.abs(over - days) <= ABOUT) return `in ${days} days`;
  const year = otherYear(from, today) ? 'numeric' : undefined;
  return `since ${new Date(from).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year })}`;
}

/** "+1.2 kg", "−0.5 kg", "0 kg" */
export function formatWeightChange(kg: number, unit: Unit): string {
  const sign = kg > 0 ? '+' : kg < 0 ? '−' : '';
  return `${sign}${formatWeight(Math.abs(kg), unit)} ${unit}`;
}
