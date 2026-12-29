import { router, useLocalSearchParams } from 'expo-router';

import { NameSheet } from '@/components/name-sheet';
import { createFolder, listFolders, renameFolder } from '@/db/templates';
import { useDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';

/** Create a template folder, or rename one with `?id=`. */
export default function FolderScreen() {
  const db = useDb();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const folders = useQuery(listFolders, []);
  const current = folders?.find((f) => f.id === id);
  if (id && !current) return null;

  return (
    <NameSheet
      title={id ? 'Rename Folder' : 'New Folder'}
      name={current?.name}
      label="Folder Name"
      action={() => (id ? 'Rename' : 'Create Folder')}
      onSave={async (name) => {
        if (id) await renameFolder(db, id, name);
        else await createFolder(db, name);
        router.back();
      }}
    />
  );
}
