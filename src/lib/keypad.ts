import type { Unit } from '@/db/types';

import { parseDuration } from './set-format';

export type FieldKind = 'weight' | 'reps' | 'time';

/** How far set rows and the keypad follow the system text size: any larger and a row no longer fits the screen. */
export const MAX_TEXT_SCALE = 1.3;

/**
 * What the keypad is typing into a field. `text` is weight or reps as typed ("62.5"), or a
 * time's digits ("130" for 1:30). A fresh entry is replaced by the next key, like selected text.
 */
export type Entry = { text: string; fresh: boolean };

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

const two = (n: number) => String(n).padStart(2, '0');

/** Starts editing a field showing `value` ("62.5", "8", "1:30"). */
export function startEntry(kind: FieldKind, value: string): Entry {
  if (kind !== 'time') return { text: value, fresh: true };
  const seconds = parseDuration(value);
  if (seconds == null) return { text: '', fresh: true };
  return { text: String(Math.floor(seconds / 60) * 100 + (seconds % 60)), fresh: true };
}

/** The entry as the field shows it, and as it's saved: times fill from the right, "130" → "1:30". */
export function entryText(kind: FieldKind, text: string): string {
  if (kind !== 'time' || text === '') return text;
  const n = Number(text);
  return `${Math.floor(n / 100)}:${two(n % 100)}`;
}

const maxLength: Record<FieldKind, number> = { weight: 6, reps: 3, time: 4 };

export function pressKey(kind: FieldKind, entry: Entry, key: Key): Entry {
  const text = entry.fresh ? '' : entry.text;
  if (key === 'back') return { text: text.slice(0, -1), fresh: false };
  if (key === '.') {
    if (kind !== 'weight' || text.includes('.')) return { text, fresh: false };
    return { text: (text === '' || text === '-' ? text + '0' : text) + '.', fresh: false };
  }
  if (text.length >= maxLength[kind]) return { text, fresh: false };
  if (kind === 'weight' && /\.\d\d$/.test(text)) return { text, fresh: false };
  // A lone zero is replaced, so typing 0 then 5 gives 5, not 05.
  if (text === '0') return { text: key, fresh: false };
  if (kind === 'time' && text === '' && key === '0') return { text: '', fresh: false };
  return { text: text + key, fresh: false };
}

/**
 * − / +: weight to the next 2.5 kg (5 lb) in that direction, reps by 1, time to the next 5 s, so
 * 137.8 lb goes up to 140, not 142.8. An empty field steps from `fallback`, the value shown in grey
 * (last time's), or from zero. Only `signed` weights (bodyweight's added weight, where minus means
 * assisted) go below zero.
 */
export function stepEntry(
  kind: FieldKind,
  entry: Entry,
  fallback: string,
  direction: 1 | -1,
  unit: Unit,
  signed = false,
): Entry {
  if (kind === 'time') {
    const current = parseDuration(entryText('time', entry.text)) ?? parseDuration(fallback) ?? 0;
    const seconds = Math.max(0, nextMultiple(current, 5, direction));
    return { text: seconds === 0 ? '0' : String(Math.floor(seconds / 60) * 100 + (seconds % 60)), fresh: false };
  }
  const parse = (t: string) => (t === '' || t === '-' || Number.isNaN(Number(t)) ? null : Number(t));
  const current = parse(entry.text) ?? parse(fallback) ?? 0;
  const step = kind === 'reps' ? 1 : unit === 'lb' ? 5 : 2.5;
  let next = nextMultiple(current, step, direction);
  if (!(kind === 'weight' && signed)) next = Math.max(0, next);
  return { text: String(Math.round(next * 100) / 100), fresh: false };
}

/** The nearest multiple of `step` past `value` in `direction`. The margin keeps 62.5 a multiple of 2.5 in floats. */
export function nextMultiple(value: number, step: number, direction: 1 | -1): number {
  const steps = value / step;
  const margin = 1e-9;
  return (direction > 0 ? Math.floor(steps + margin) + 1 : Math.ceil(steps - margin) - 1) * step;
}
