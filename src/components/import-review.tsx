import { useMemo, useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { FormFact, FormRow } from '@/components/form';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Mass } from '@/components/page/mass';
import { Page, PageHeading, usePage, usePageScroll } from '@/components/page/page';
import { Fact, Quiet, Tick } from '@/components/page/parts';
import { SetLine } from '@/components/past/set-line';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { importKey, nameKey, summarize, type ImportPlan, type Unmatched } from '@/db/transfer';
import type { Unit } from '@/db/types';
import { setTitle } from '@/lib/one/words';
import { setLabels } from '@/lib/set-format';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';
import { inferKind, type ImportedWorkout, type ParsedFile } from '@/lib/workout-csv';

type Props = {
  file: ParsedFile;
  plan: ImportPlan;
  /** The app's unit, for showing weights. */
  unit: Unit;
  /** The unit the file's weights are in, when it doesn't say. */
  fileUnit: Unit;
  onFileUnit: (unit: Unit) => void;
  excluded: Set<string>;
  onExcluded: (excluded: Set<string>) => void;
  /** Chosen exercise id per unmatched name; absent means create it. */
  choices: Map<string, string>;
  onChoices: (choices: Map<string, string>) => void;
  /** Back to matching columns, for a file that went through it. */
  onColumns?: () => void;
  onImport: () => void;
  onDone: () => void;
};

type Item = { type: 'month'; title: string } | { type: 'workout'; workout: ImportedWorkout; logged: boolean };

type SheetState =
  { type: 'workout'; workout: ImportedWorkout } | { type: 'exercises' } | { type: 'exercise'; name: string };

const dayText = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const volumeText = (kg: number, unit: Unit) => `${Math.round(toDisplayWeight(kg, unit)).toLocaleString()} ${unit}`;

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** The file's workouts before anything is written: what's in it, and what's about to happen. */
export function ImportReview({
  file,
  plan,
  unit,
  fileUnit,
  onFileUnit,
  excluded,
  onExcluded,
  choices,
  onChoices,
  onColumns,
  onImport,
  onDone,
}: Props) {
  const paper = usePaper();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [open, setOpen] = useState(false);

  const kept = useMemo(() => plan.workouts.filter((w) => !excluded.has(importKey(w))), [plan, excluded]);
  const summary = useMemo(() => summarize(kept), [kept]);
  const used = useMemo(() => new Set(kept.flatMap((w) => w.exercises.map((e) => nameKey(e.name)))), [kept]);
  const unmatched = plan.unmatched.filter((u) => used.has(nameKey(u.name)));
  const allKept = kept.length === plan.workouts.length;

  const items = useMemo(() => {
    const list: Item[] = [];
    let month = '';
    const all = [
      ...plan.workouts.map((workout) => ({ workout, logged: false })),
      ...plan.logged.map((workout) => ({ workout, logged: true })),
    ].sort((a, b) => b.workout.started_at - a.workout.started_at);
    for (const entry of all) {
      const title = new Date(entry.workout.started_at).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
      if (title !== month) list.push({ type: 'month', title: (month = title) });
      list.push({ type: 'workout', ...entry });
    }
    return list;
  }, [plan]);

  const show = (state: SheetState) => {
    setSheet(state);
    setOpen(true);
  };

  const toggle = (workout: ImportedWorkout) => {
    const next = new Set(excluded);
    const key = importKey(workout);
    if (!next.delete(key)) next.add(key);
    onExcluded(next);
  };

  const choose = (u: Unmatched, id: string | null) => {
    const next = new Map(choices);
    if (id) next.set(nameKey(u.name), id);
    else next.delete(nameKey(u.name));
    onChoices(next);
    show({ type: 'exercises' });
  };

  const chosenName = (u: Unmatched) => {
    const id = choices.get(nameKey(u.name));
    return id ? (u.suggestions.find((e) => e.id === id)?.name ?? 'New') : 'New';
  };

  const target = sheet?.type === 'exercise' ? plan.unmatched.find((u) => u.name === sheet.name) : undefined;

  const nothingNew = plan.workouts.length === 0;

  const head = (
    <>
      <PageHeading title={nothingNew ? 'Nothing New' : 'Import'} />
      {!nothingNew && (
        <Mass
          shown={{ figure: kept.length.toLocaleString(), unit: kept.length === 1 ? 'workout' : 'workouts' }}
          readings={[{ figure: plan.workouts.length.toLocaleString(), unit: 'workouts' }]}
          style={styles.count}
        />
      )}
      <View style={styles.facts}>
        <FormFact label="From" value={file.source} />
        {summary.first !== null && <FormFact label="First" value={dayText(summary.first)} />}
        {summary.last !== null && summary.last !== summary.first && (
          <FormFact label="Last" value={dayText(summary.last)} />
        )}
        {!nothingNew && (
          <>
            <FormFact label="Exercises" value={summary.exercises.toLocaleString()} />
            <FormFact label="Sets" value={summary.sets.toLocaleString()} />
            {summary.volumeKg > 0 && <FormFact label="Volume" value={volumeText(summary.volumeKg, unit)} />}
          </>
        )}
        {plan.logged.length > 0 && <FormFact label="Already Logged" value={plan.logged.length.toLocaleString()} />}
        {(file.skippedRows ?? 0) > 0 && <FormFact label="Rows Skipped" value={file.skippedRows!.toLocaleString()} />}
        {!file.unitKnown && (
          <FormRow label="Weights In" value={fileUnit} onPress={() => onFileUnit(fileUnit === 'kg' ? 'lb' : 'kg')} />
        )}
        {onColumns && <FormRow page label="Columns" onPress={onColumns} />}
        {unmatched.length > 0 && (
          <FormRow
            page
            label="New Exercises"
            value={unmatched.length.toLocaleString()}
            onPress={() => show({ type: 'exercises' })}
          />
        )}
      </View>
      <View style={styles.titled}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[styles.title, { color: paper.ink }]}>
          Workouts
        </Text>
        {plan.workouts.length > 1 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => onExcluded(allKept ? new Set(plan.workouts.map(importKey)) : new Set())}
            style={({ pressed }) => [styles.all, pressed && styles.pressed]}>
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
              {allKept ? 'Deselect All' : 'Select All'}
            </Text>
          </Pressable>
        )}
      </View>
    </>
  );

  return (
    <Page
      over
      leave="close"
      title="Import"
      foot={
        <GoButton
          kind="import"
          title={
            nothingNew ? 'Done' : kept.length === 0 ? 'Select Workouts' : `Import ${plural(kept.length, 'Workout')}`
          }
          disabled={!nothingNew && kept.length === 0}
          onPress={nothingNew ? onDone : onImport}
        />
      }>
      <Rows
        items={items}
        excluded={excluded}
        head={head}
        onToggle={toggle}
        onOpen={(workout) => show({ type: 'workout', workout })}
      />

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        onClosed={() => setSheet(null)}
        title={
          sheet?.type === 'workout'
            ? sheet.workout.name
            : sheet?.type === 'exercise'
              ? sheet.name
              : sheet?.type === 'exercises'
                ? 'New Exercises'
                : undefined
        }
        onBack={sheet?.type === 'exercise' ? () => show({ type: 'exercises' }) : undefined}>
        {sheet?.type === 'workout' && <WorkoutDetail workout={sheet.workout} unit={unit} />}
        {sheet?.type === 'exercises' && (
          <SheetGroup>
            {unmatched.map((u) => (
              <SheetRow
                key={u.name}
                title={u.name}
                value={chosenName(u)}
                nested
                onPress={() => show({ type: 'exercise', name: u.name })}
              />
            ))}
          </SheetGroup>
        )}
        {target && (
          <SheetGroup>
            <SheetRow
              title="Create New Exercise"
              selected={!choices.has(nameKey(target.name))}
              onPress={() => choose(target, null)}
            />
            {target.suggestions.map((e) => (
              <SheetRow
                key={e.id}
                title={e.name}
                selected={choices.get(nameKey(target.name)) === e.id}
                onPress={() => choose(target, e.id)}
              />
            ))}
          </SheetGroup>
        )}
      </Sheet>
    </Page>
  );
}

type RowsProps = {
  items: Item[];
  excluded: Set<string>;
  head: ReactElement;
  onToggle: (workout: ImportedWorkout) => void;
  onOpen: (workout: ImportedWorkout) => void;
};

function Rows({ items, excluded, head, onToggle, onOpen }: RowsProps) {
  const paper = usePaper();
  const { heading, end } = usePage();
  const onScroll = usePageScroll();
  return (
    <Animated.FlatList
      data={items}
      extraData={excluded}
      keyExtractor={(item) => (item.type === 'workout' ? importKey(item.workout) : item.title)}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: heading, paddingBottom: end }}
      ListHeaderComponent={head}
      renderItem={({ item }) =>
        item.type === 'month' ? (
          <Text accessibilityRole="header" style={[words.text, words.strong, styles.month, { color: paper.dim }]}>
            {item.title}
          </Text>
        ) : (
          <WorkoutRow
            workout={item.workout}
            logged={item.logged}
            selected={!excluded.has(importKey(item.workout))}
            onToggle={() => onToggle(item.workout)}
            onOpen={() => onOpen(item.workout)}
          />
        )
      }
    />
  );
}

function WorkoutRow({
  workout,
  logged,
  selected,
  onToggle,
  onOpen,
}: {
  workout: ImportedWorkout;
  logged: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const paper = usePaper();
  const sets = workout.exercises.reduce((total, e) => total + e.sets.length, 0);
  const date = new Date(workout.started_at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return (
    <View style={styles.row}>
      {/* One that's here already can't be chosen: the place for that stays, so the names keep to one line. */}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected, disabled: logged }}
        accessibilityLabel={workout.name}
        accessibilityElementsHidden={logged}
        importantForAccessibility={logged ? 'no-hide-descendants' : 'auto'}
        disabled={logged}
        onPress={onToggle}
        style={styles.tick}>
        {!logged && <Tick on={selected} />}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}>
        <View style={styles.told}>
          <Text numberOfLines={1} style={[styles.name, { color: logged ? paper.dim : paper.ink }]}>
            {workout.name}
          </Text>
          <Text numberOfLines={1} style={[words.small, { color: paper.dim }]}>
            {date} · {plural(workout.exercises.length, 'exercise')} · {plural(sets, 'set')}
          </Text>
        </View>
        {logged ? (
          <Text style={[words.small, { color: paper.dim }]}>Logged</Text>
        ) : (
          <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />
        )}
      </Pressable>
    </View>
  );
}

function WorkoutDetail({ workout, unit }: { workout: ImportedWorkout; unit: Unit }) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { sets, volumeKg } = summarize([workout]);
  const seconds = Math.round((workout.ended_at - workout.started_at) / 1000);
  const facts = [
    seconds >= 60 && { figure: formatHoursMinutes(seconds), what: 'time' },
    volumeKg > 0 && { figure: Math.round(toDisplayWeight(volumeKg, unit)).toLocaleString(), what: unit },
    { figure: sets.toLocaleString(), what: sets === 1 ? 'set' : 'sets' },
  ].filter((fact) => !!fact);
  return (
    <>
      <Text style={[words.text, { color: paper.dim }]}>
        {new Date(workout.started_at).toLocaleDateString(undefined, {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}
      </Text>
      {workout.notes !== '' && <Text style={[words.text, { color: paper.ink }]}>{workout.notes}</Text>}
      <View style={styles.figures}>
        {facts.map(({ figure, what }) => (
          <View key={what} accessible style={{ maxWidth: (width - 2 * EDGE) / facts.length - 8 }}>
            <Fact size="small">{figure}</Fact>
            <Quiet small>{what}</Quiet>
          </View>
        ))}
      </View>
      {workout.exercises.map((e, i) => {
        const labels = setLabels(e.sets);
        const tagged = e.sets.map((set, at) => ({ ...set, id: String(at) }));
        const kind = inferKind(e.sets);
        return (
          <View key={`${i}${e.name}`} style={styles.exercise}>
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.exerciseName, { color: paper.ink }]}>
              {e.name}
            </Text>
            {e.notes !== '' && <Text style={[words.text, { color: paper.dim }]}>{e.notes}</Text>}
            <View style={styles.sets}>
              {tagged.map((set, at) => (
                <SetLine
                  key={set.id}
                  set={set}
                  label={labels[at]}
                  said={setTitle(tagged, set)}
                  kind={kind}
                  unit={unit}
                />
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.55 },
  count: { marginTop: 20 },
  facts: { marginTop: 34, paddingHorizontal: EDGE },
  titled: {
    marginTop: 64,
    paddingLeft: EDGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  all: { minHeight: 44, paddingHorizontal: EDGE, justifyContent: 'center' },
  month: { marginTop: 24, marginBottom: 6, paddingHorizontal: EDGE },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72 },
  tick: { alignSelf: 'stretch', paddingLeft: EDGE, width: EDGE + 27 + 14, justifyContent: 'center' },
  body: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: EDGE },
  told: { flex: 1, gap: 3 },
  name: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.4 },
  figures: { marginTop: 12, flexDirection: 'row', justifyContent: 'space-between' },
  exercise: { marginTop: 24 },
  exerciseName: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.62 },
  sets: { marginTop: 8 },
});
