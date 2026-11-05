import { File, Paths } from 'expo-file-system';

/**
 * Opens the system file picker and copies the choice into the cache. Android's picked address only
 * works from here, so the import screen reads the copy. Null when cancelled.
 */
export async function pickWorkoutFile(): Promise<{ uri: string; name: string } | null> {
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
  });
  if (picked.canceled) return null;
  const copy = new File(Paths.cache, 'workout-import.csv');
  copy.create({ overwrite: true });
  await copy.write(await picked.result.text());
  // On Android the name can be a provider's id, such as "msf:22": no use to anyone.
  return { uri: copy.uri, name: /\.\w+$/.test(picked.result.name) ? picked.result.name : '' };
}
