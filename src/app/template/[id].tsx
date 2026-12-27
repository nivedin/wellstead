import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { useConfirm } from '@/components/confirm';
import { BarWord, Page } from '@/components/page/page';
import { EditFoot, EditKeys } from '@/components/template/edit-foot';
import { EditList } from '@/components/template/edit-list';
import { useDraft } from '@/components/template/use-draft';
import { useTyping } from '@/components/template/use-typing';
import { listExercises } from '@/db/exercises';
import type { Settings } from '@/db/settings';
import { deleteTemplate, listFolders, saveTemplate, type TemplateDraft } from '@/db/templates';
import type { Exercise, TemplateFolder } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { pickExercises } from '@/lib/exercise-pick';
import { withAdded } from '@/lib/template-draft';
import { clearUndo } from '@/lib/undo';

/** A template to edit, or `new` to make one, in `?folder=`. */
export default function TemplateScreen() {
  const { id, folder } = useLocalSearchParams<{ id: string; folder?: string }>();
  const isNew = id === 'new';
  const { draft, dirty, latest, change } = useDraft(id, folder);
  const exercises = useQuery((db) => listExercises(db), []);
  const folders = useQuery(listFolders, []);
  const settings = useSettings();
  if (!draft || !exercises || !folders || !settings) return <Page over leave="close" title="" />;
  return (
    <Editor
      isNew={isNew}
      draft={draft}
      dirty={dirty}
      latest={latest}
      change={change}
      exercises={new Map(exercises.map((e) => [e.id, e]))}
      folders={folders}
      settings={settings}
    />
  );
}

type Props = {
  isNew: boolean;
  draft: TemplateDraft;
  dirty: boolean;
  latest: () => TemplateDraft | null;
  change: (to: (draft: TemplateDraft) => TemplateDraft) => void;
  exercises: Map<string, Exercise>;
  folders: TemplateFolder[];
  settings: Settings;
};

function Editor({ isNew, draft, dirty, latest, change, exercises, folders, settings }: Props) {
  const db = useSQLiteContext();
  const [confirm, confirmSheet] = useConfirm();
  const typing = useTyping({ draft, latest, change, exercises, unit: settings.unit });
  const [added, setAdded] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  // An Undo offered here puts a set back in this draft only.
  useEffect(() => clearUndo, []);

  // Leave only after the render that lets the guard below out.
  useEffect(() => {
    if (leaving) router.back();
  }, [leaving]);
  usePreventRemove(dirty && !leaving, async () => {
    if (await confirm({ title: 'Discard changes?', action: 'Discard', cancel: 'Keep Editing' })) setLeaving(true);
  });

  const add = () => {
    typing.does.finish();
    pickExercises(
      (ids) => {
        if (ids.length === 0) return;
        change((d) => withAdded(d, ids));
        setAdded(latest()?.exercises.at(-ids.length)?.id ?? null);
      },
      { around: draft.exercises.map((e) => e.exercise_id) },
    );
  };
  const save = async () => {
    await saveTemplate(db, draft);
    setLeaving(true);
  };

  const named = draft.name.trim() !== '';
  const empty = draft.exercises.length === 0;
  return (
    <Page
      over
      leave="close"
      title={draft.name.trim() || 'New Template'}
      typed
      // With nothing in it yet its button adds the first exercises.
      actions={empty && named && <BarWord title="Save" onPress={save} />}
      foot={<EditFoot typing={typing} empty={empty} named={named} onAdd={add} onSave={save} />}
      keys={<EditKeys typing={typing} />}>
      <EditList
        draft={draft}
        change={change}
        exercises={exercises}
        folders={folders}
        settings={settings}
        typing={typing}
        isNew={isNew}
        added={added}
        confirm={confirm}
        onDelete={async () => {
          await deleteTemplate(db, draft.id);
          setLeaving(true);
        }}
      />
      {confirmSheet}
    </Page>
  );
}
