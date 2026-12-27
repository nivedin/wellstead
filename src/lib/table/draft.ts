import type { SetTag, SetValues } from '@/db/types';

type Row = SetValues & { id: string; tag: SetTag; completed_at: number | null };

/**
 * An exercise's sets with a change to one of them that isn't stored yet, and what it carries down to the sets below:
 * as they'll be once it is (`carryDown`). The number that's `typing` stays in its own row till it's all there.
 */
export function withChange<T extends Row>(
  sets: T[],
  id: string,
  patch: Partial<SetValues>,
  typing: keyof SetValues | null = null,
): T[] {
  const at = sets.findIndex((s) => s.id === id);
  if (at < 0) return sets;
  const before = sets[at];
  const changed = [...sets];
  changed[at] = { ...before, ...patch };
  for (const field of ['weight_kg', 'reps', 'seconds'] as const) {
    const value = patch[field];
    if (field === typing || value === undefined || value === before[field]) continue;
    for (let i = at + 1; i < sets.length; i++) {
      if (sets[i].tag !== before.tag) continue;
      if (sets[i].completed_at != null || sets[i][field] !== before[field]) break;
      changed[i] = { ...changed[i], [field]: value };
    }
  }
  return changed;
}
