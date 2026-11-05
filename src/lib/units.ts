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

/** 1500 → "25min", 3600 → "1h", 5100 → "1h 25min" */
export function formatHoursMinutes(totalSeconds: number): string {
  const total = Math.round(Math.max(0, totalSeconds) / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}min`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}min`;
}

const ML_PER_FL_OZ = 29.5735;

/** Water goes with the weight unit: ml with kg, fl oz with lb. */
export function waterUnit(unit: Unit): 'ml' | 'fl oz' {
  return unit === 'lb' ? 'fl oz' : 'ml';
}

export function toDisplayWater(ml: number, unit: Unit): number {
  return Math.round(unit === 'lb' ? ml / ML_PER_FL_OZ : ml);
}

export function fromDisplayWater(value: number, unit: Unit): number {
  return unit === 'lb' ? value * ML_PER_FL_OZ : value;
}

/** One glass: 250 ml, or 8 fl oz. */
export function glassMl(unit: Unit): number {
  return unit === 'lb' ? fromDisplayWater(8, unit) : 250;
}
