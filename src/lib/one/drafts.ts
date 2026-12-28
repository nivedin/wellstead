import type { SetValues } from '@/db/types';

/** Stores a change, but for what's been `said` in its place. */
type Save = (said?: Partial<SetValues>) => Promise<void>;

/** The changes made on the page that aren't stored yet, by their set. */
const drafts = new Map<string, Save>();

export const holdDraft = (setId: string, save: Save): void => void drafts.set(setId, save);
export const dropDraft = (setId: string): void => void drafts.delete(setId);

/** For what's about to log a set from elsewhere in the app: what's being changed in it goes in first, but for what's `said`. */
export async function saveDraft(setId: string, said: Partial<SetValues>): Promise<void> {
  await drafts.get(setId)?.(said);
}

/** For what reads the workout next: everything that's being changed is stored first. */
export async function saveDrafts(): Promise<void> {
  for (const save of [...drafts.values()]) await save();
}
