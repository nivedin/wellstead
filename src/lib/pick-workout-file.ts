import { File, Paths } from 'expo-file-system';

/** Where a picked file is copied to. The import screen reads this and nothing else, whatever opened it. */
export const pickedWorkoutFile = () => new File(Paths.cache, 'workout-import.csv');

/**
 * Opens the system file picker and copies the choice into the cache. Android's picked address only
 * works from here, so the import screen reads the copy. Null when cancelled.
 */
export async function pickWorkoutFile(): Promise<{ name: string } | null> {
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
  });
  if (picked.canceled) return null;
  const copy = pickedWorkoutFile();
  copy.create({ overwrite: true });
  await copy.write(await picked.result.text());
  // On Android the name can be a provider's id, such as "msf:22": no use to anyone.
  return { name: /\.\w+$/.test(picked.result.name) ? picked.result.name : '' };
}
