import type { Unit } from '@/db/types';

import { addDays, startOfDay } from './days';
import { formatWeight } from './units';

type Entry = { kg: number; logged_at: number };

/** Kilograms gained over the `days` before the latest of `entries` (newest first), or null with fewer than two. */
export function weightChange(entries: Entry[], days: number): number | null {
  if (entries.length < 2) return null;
  const [latest] = entries;
  const cutoff = addDays(startOfDay(latest.logged_at), -days + 1);
  const baseline = entries.find((e) => e.logged_at < cutoff) ?? entries[entries.length - 1];
  return Math.round((latest.kg - baseline.kg) * 100) / 100;
}

/** "+1.2 kg", "−0.5 kg", "0 kg" */
export function formatWeightChange(kg: number, unit: Unit): string {
  const sign = kg > 0 ? '+' : kg < 0 ? '−' : '';
  return `${sign}${formatWeight(Math.abs(kg), unit)} ${unit}`;
}
