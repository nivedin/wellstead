import type { Unit } from '@/db/types';

const KG_PER_LB = 0.45359237;

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** kg keeps two decimals for 1.25 kg plates; lb needs only one. */
export function toDisplayWeight(kg: number, unit: Unit): number {
  return unit === 'lb' ? round(kg / KG_PER_LB, 1) : round(kg, 2);
}

export function fromDisplayWeight(value: number, unit: Unit): number {
  return unit === 'lb' ? value * KG_PER_LB : value;
}

export function formatWeight(kg: number, unit: Unit): string {
  return String(toDisplayWeight(kg, unit));
}

/** 75 → "1:15", 3725 → "1:02:05" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}
