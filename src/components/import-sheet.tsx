import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { Sheet, SheetButton, SheetGroup, SheetRow } from '@/components/sheet';
import { nameKey, planImport, runImport, type ImportPlan } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { parseWorkoutCsv, type ParsedFile } from '@/lib/workout-csv';

type Props = {
  /** The picked file's text; the sheet opens while this is set. */
  text: string | null;
  unit: Unit;
  onClose: () => void;
  /** Called after the sheet has closed, with how many workouts were added (0 if none). */
  onDone: (imported: number) => void;
  /** Called when the file is neither a Hevy nor a Strong export. */
  onUnreadable: () => void;
};

const sourceTitles = { hevy: 'Hevy', strong: 'Strong' };

/**
 * Reviews a file before importing: how many workouts are new, the weight unit when the file
 * doesn't say, and what to do with exercise names that don't match one here.
 */
export function ImportSheet({ text, unit, onClose, onDone, onUnreadable }: Props) {
  const db = useSQLiteContext();
  const [fileUnit, setFileUnit] = useState<Unit>(unit);
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  // Chosen exercise id per unmatched name; absent means create it.
  const [choices, setChoices] = useState(new Map<string, string>());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const imported = useRef(0);

  const unreadable = useEffectEvent(onUnreadable);

  useEffect(() => {
    if (text == null) return;
    const parsed = parseWorkoutCsv(text, fileUnit);
    if (!parsed) {
      unreadable();
      return;
    }
    let current = true;
    planImport(db, parsed).then((p) => {
      if (!current) return;
      setFile(parsed);
      setPlan(p);
    });
    return () => {
      current = false;
    };
  }, [db, text, fileUnit]);

  const visible = text != null && plan != null;
  const unmatched = plan?.unmatched ?? [];
  const target = unmatched.find((u) => u.name === editing);
  const count = plan?.workouts.length ?? 0;

  const reset = () => {
    setFile(null);
    setPlan(null);
    setChoices(new Map());
    setEditing(null);
    setFileUnit(unit);
    const n = imported.current;
    imported.current = 0;
    onDone(n);
  };

  const run = async () => {
    if (!plan || busy) return;
    setBusy(true);
    try {
      imported.current = await runImport(db, plan, new Map(choices));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setBusy(false);
      onClose();
    }
  };

  const choose = (name: string, exerciseId: string | null) => {
    const next = new Map(choices);
    if (exerciseId) next.set(nameKey(name), exerciseId);
    else next.delete(nameKey(name));
    setChoices(next);
    setEditing(null);
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={reset}
      title={target ? target.name : file ? `Import from ${sourceTitles[file.source]}` : undefined}
      onBack={target ? () => setEditing(null) : undefined}>
      {target ? (
        <SheetGroup>
          <SheetRow
            title="Create New Exercise"
            selected={!choices.has(nameKey(target.name))}
            onPress={() => choose(target.name, null)}
          />
          {target.suggestions.map((e) => (
            <SheetRow
              key={e.id}
              title={e.name}
              separator
              selected={choices.get(nameKey(target.name)) === e.id}
              onPress={() => choose(target.name, e.id)}
            />
          ))}
        </SheetGroup>
      ) : (
        plan &&
        file && (
          <>
            <SheetGroup>
              <SheetRow title="New Workouts" value={String(count)} />
              {plan.duplicates > 0 && <SheetRow title="Already Logged" value={String(plan.duplicates)} separator />}
              {!file.unitKnown && (
                <SheetRow
                  title="Weights In"
                  value={fileUnit}
                  separator
                  onPress={() => setFileUnit(fileUnit === 'kg' ? 'lb' : 'kg')}
                />
              )}
            </SheetGroup>

            {count > 0 && unmatched.length > 0 && (
              <SheetGroup>
                {unmatched.map((u, i) => {
                  const chosen = choices.get(nameKey(u.name));
                  return (
                    <SheetRow
                      key={u.name}
                      title={u.name}
                      value={chosen ? (u.suggestions.find((e) => e.id === chosen)?.name ?? '') : 'New'}
                      nested
                      separator={i > 0}
                      onPress={() => setEditing(u.name)}
                    />
                  );
                })}
              </SheetGroup>
            )}

            <SheetButton
              title={count === 0 ? 'Nothing New' : count === 1 ? 'Import 1 Workout' : `Import ${count} Workouts`}
              tone="accent"
              onPress={count === 0 ? onClose : run}
            />
          </>
        )
      )}
    </Sheet>
  );
}
