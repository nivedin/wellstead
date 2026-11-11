import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/button';
import { ImportColumns, type ColumnChoice } from '@/components/import-columns';
import { ImportReview } from '@/components/import-review';
import { ImportDone, ImportProblem, ImportProgress, ImportReading } from '@/components/import-status';
import { importKey, narrowPlan, planImport, runImport, type ImportPlan } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { useSettings } from '@/db/use-query';
import { parseMapped, readWorkoutFile, type ReadResult } from '@/lib/csv-columns';
import { pickedWorkoutFile, pickWorkoutFile } from '@/lib/pick-workout-file';
import type { ParsedFile } from '@/lib/workout-csv';

type Loaded = { read: ReadResult } | { failed: true };

/** A frame for the loader to appear before parsing takes the JS thread. */
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export default function ImportScreen() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ name?: string }>();
  const settings = useSettings();
  // `pick` counts the files chosen, as each is copied to the same place.
  const [picked, setPicked] = useState({ name: params.name, pick: 0 });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [fileUnit, setFileUnit] = useState<Unit | null>(null);
  const [columns, setColumns] = useState<ColumnChoice | null>(null);
  const [matching, setMatching] = useState(true);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [excluded, setExcluded] = useState(new Set<string>());
  const [choices, setChoices] = useState(new Map<string, string>());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const unit = settings?.unit;
  const running = progress != null && imported == null && !failed;

  // Going back mid-import would leave the page while the transaction runs.
  usePreventRemove(running, () => {});

  useEffect(() => {
    if (!unit) return;
    let current = true;
    (async () => {
      await nextFrame();
      try {
        const text = await pickedWorkoutFile().text();
        await nextFrame();
        if (current) setLoaded({ read: readWorkoutFile(text, unit) });
      } catch {
        if (current) setLoaded({ failed: true });
      }
    })();
    return () => {
      current = false;
    };
  }, [picked.pick, unit]);

  const read = loaded && 'read' in loaded ? loaded.read : null;
  const chosenUnit = fileUnit ?? unit ?? 'kg';

  const file = useMemo((): ParsedFile | null => {
    if (read?.type === 'parsed') return read.parse(chosenUnit);
    if (read?.type === 'columns' && columns) {
      const { workouts, skippedRows } = parseMapped(read.rows, columns.map, columns);
      return { source: 'CSV', unitKnown: true, workouts, skippedRows };
    }
    return null;
  }, [read, chosenUnit, columns]);

  useEffect(() => {
    if (!file) return;
    let current = true;
    planImport(db, file).then(
      (p) => {
        if (current) setPlan(p);
      },
      // A file that can't be planned is one that can't be opened, not a loader that never ends.
      () => {
        if (current) setLoaded({ failed: true });
      },
    );
    return () => {
      current = false;
    };
  }, [db, file]);

  const startOver = useCallback(async () => {
    let next: Awaited<ReturnType<typeof pickWorkoutFile>>;
    try {
      next = await pickWorkoutFile();
    } catch {
      // The choice couldn't be read: say so, without the last file's name.
      setPicked((last) => ({ ...last, name: undefined }));
      setLoaded({ failed: true });
      return;
    }
    if (!next) return;
    setLoaded(null);
    setPlan(null);
    setColumns(null);
    setMatching(true);
    setExcluded(new Set());
    setChoices(new Map());
    setPicked((last) => ({ name: next.name, pick: last.pick + 1 }));
  }, []);

  const run = async () => {
    if (!plan) return;
    const kept = narrowPlan(plan, (w) => !excluded.has(importKey(w)));
    setFailed(false);
    setProgress({ done: 0, total: kept.workouts.length });
    try {
      const count = await runImport(db, kept, new Map(choices), (done, total) => setProgress({ done, total }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setImported(count);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setFailed(true);
    }
  };

  const cancel = (
    <Button title="Cancel" variant="plain" size="small" header onPress={() => router.back()} />
  );
  const screen = (title: string, canCancel = true) => (
    <Stack.Screen
      options={{
        title,
        headerTitleAlign: 'center',
        headerLeft: canCancel ? () => cancel : () => null,
        headerBackVisible: false,
        gestureEnabled: !running,
      }}
    />
  );

  if (imported != null) {
    return (
      <>
        {screen('Import', false)}
        <ImportDone
          count={imported}
          onHistory={() => router.dismissTo({ pathname: '/train', params: { show: 'history' } })}
          onDone={() => router.back()}
        />
      </>
    );
  }
  if (failed) {
    return (
      <>
        {screen('Import')}
        <ImportProblem
          title="Import Failed"
          detail="Nothing was imported."
          action="Try Again"
          onAction={run}
        />
      </>
    );
  }
  if (progress) {
    return (
      <>
        {screen('Import', false)}
        <ImportProgress done={progress.done} total={progress.total} />
      </>
    );
  }
  if (loaded && 'failed' in loaded) {
    return (
      <>
        {screen('Import')}
        <ImportProblem
          title="Can’t Open This File"
          detail={picked.name ?? ''}
          action="Choose Another File"
          onAction={startOver}
        />
      </>
    );
  }
  if (read?.type === 'empty') {
    return (
      <>
        {screen('Import')}
        <ImportProblem
          title="No Workouts in This File"
          detail={picked.name ?? ''}
          action="Choose Another File"
          onAction={startOver}
        />
      </>
    );
  }
  if (read?.type === 'unsupported') {
    return (
      <>
        {screen('Import')}
        <ImportProblem
          title={`Can’t Read ${read.app} Exports Yet`}
          detail={picked.name ?? ''}
          action="Choose Another File"
          onAction={startOver}
        />
      </>
    );
  }
  if (read?.type === 'columns' && matching && unit) {
    return (
      <>
        {screen('Match Columns')}
        <ImportColumns
          header={read.header}
          rows={read.rows}
          initial={columns ?? { map: read.map, unit, dateOrder: 'dmy' }}
          onContinue={(choice) => {
            setPlan(null);
            setColumns(choice);
            setMatching(false);
          }}
        />
      </>
    );
  }
  if (file && plan && unit) {
    return (
      <>
        {screen('Review')}
        <ImportReview
          file={file}
          plan={plan}
          unit={unit}
          fileUnit={chosenUnit}
          onFileUnit={setFileUnit}
          excluded={excluded}
          onExcluded={setExcluded}
          choices={choices}
          onChoices={setChoices}
          onColumns={read?.type === 'columns' ? () => setMatching(true) : undefined}
          onImport={run}
          onDone={() => router.back()}
        />
      </>
    );
  }
  return (
    <>
      {screen('Import')}
      <ImportReading name={picked.name} />
    </>
  );
}
