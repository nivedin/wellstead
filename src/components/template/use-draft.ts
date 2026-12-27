import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { getTemplateDraft, newTemplateDraft, type TemplateDraft } from '@/db/templates';

/** The template to edit, or a new one in `folder`, as it is so far. Null till it's been read. */
export function useDraft(id: string, folder: string | undefined) {
  const db = useSQLiteContext();
  const isNew = id === 'new';
  const [draft, setDraft] = useState<TemplateDraft | null>(() => (isNew ? newTemplateDraft(folder ?? null) : null));
  const [dirty, setDirty] = useState(false);
  // Two touches can come before the first is drawn: each goes on from what the one before left.
  const newest = useRef(draft);
  useEffect(() => {
    if (isNew) return;
    // One that's gone, such as deleted on another phone, has nothing to edit.
    getTemplateDraft(db, id).then(
      (found) => {
        if (!found) return router.back();
        newest.current = found;
        setDraft(found);
      },
      () => router.back(),
    );
  }, [db, id, isNew]);
  return {
    draft,
    dirty,
    latest: () => newest.current,
    change: (to: (draft: TemplateDraft) => TemplateDraft) => {
      if (!newest.current) return;
      newest.current = to(newest.current);
      setDraft(newest.current);
      setDirty(true);
    },
  };
}
