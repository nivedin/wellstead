import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FormGroup, FormRow } from '@/components/form';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { SetRows } from '@/components/set-rows';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { Stat } from '@/components/stat';
import { radius, spacing, useColors } from '@/constants/theme';
import { dimmed } from '@/lib/colors';
import { importKey, nameKey, summarize, type ImportPlan, type Unmatched } from '@/db/transfer';
import type { Unit } from '@/db/types';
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

type Item =
  { type: 'title' } | { type: 'month'; title: string } | { type: 'workout'; workout: ImportedWorkout; logged: boolean };

type SheetState =
  { type: 'workout'; workout: ImportedWorkout } | { type: 'exercises' } | { type: 'exercise'; name: string };

const monthRange = (first: number, last: number) => {
  const format = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  return format(first) === format(last) ? format(first) : `${format(first)} – ${format(last)}`;
};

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
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [open, setOpen] = useState(false);

  const kept = useMemo(() => plan.workouts.filter((w) => !excluded.has(importKey(w))), [plan, excluded]);
  const summary = useMemo(() => summarize(kept), [kept]);
  const used = useMemo(() => new Set(kept.flatMap((w) => w.exercises.map((e) => nameKey(e.name)))), [kept]);
  const unmatched = plan.unmatched.filter((u) => used.has(nameKey(u.name)));
  const allKept = kept.length === plan.workouts.length;

  const items = useMemo(() => {
    const list: Item[] = [{ type: 'title' }];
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

  const hero = (
    <View style={styles.hero}>
      {/* Stats sit where the pale low light would be, so the right light stands in for it, dimmed. */}
      <GrainyGradient colors={{ ...c.gradient, low: dimmed(c.gradient.right, 0.5) }} still />
      <Text style={styles.heroSource}>{file.source}</Text>
      <Text style={styles.heroTitle}>{nothingNew ? 'Nothing New' : plural(kept.length, 'Workout')}</Text>
      {summary.first != null && <Text style={styles.heroRange}>{monthRange(summary.first, summary.last!)}</Text>}
      {!nothingNew && (
        <View style={styles.heroStats}>
          <HeroStat label="Sets" value={summary.sets.toLocaleString()} />
          <HeroStat label="Exercises" value={summary.exercises.toLocaleString()} />
          <HeroStat label="Volume" value={volumeText(summary.volumeKg, unit)} wide />
        </View>
      )}
    </View>
  );

  const hasOptions = !file.unitKnown || onColumns;
  const notices = plan.logged.length > 0 || (file.skippedRows ?? 0) > 0;

  return (
    <View style={[styles.page, { backgroundColor: c.background }]}>
      <FlashList
        data={items}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
        getItemType={(item) => item.type}
        keyExtractor={(item) =>
          item.type === 'workout' ? importKey(item.workout) : item.type === 'month' ? item.title : item.type
        }
        ListHeaderComponent={
          <View style={styles.header}>
            {hero}
            {notices && (
              <FormGroup>
                {plan.logged.length > 0 && (
                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: c.text }]}>Already Logged</Text>
                    <Text style={[styles.infoValue, { color: c.textSecondary }]}>
                      {plan.logged.length.toLocaleString()}
                    </Text>
                  </View>
                )}
                {(file.skippedRows ?? 0) > 0 && (
                  <View
                    style={[
                      styles.infoRow,
                      plan.logged.length > 0 && {
                        borderTopColor: c.separator,
                        borderTopWidth: StyleSheet.hairlineWidth,
                      },
                    ]}>
                    <Text style={[styles.infoLabel, { color: c.text }]}>Rows Skipped</Text>
                    <Text style={[styles.infoValue, { color: c.textSecondary }]}>
                      {file.skippedRows!.toLocaleString()}
                    </Text>
                  </View>
                )}
              </FormGroup>
            )}
            {hasOptions && (
              <FormGroup>
                {!file.unitKnown && (
                  <Pressable accessibilityRole="button" onPress={() => onFileUnit(fileUnit === 'kg' ? 'lb' : 'kg')}>
                    <FormRow label="Weights In" value={fileUnit} />
                  </Pressable>
                )}
                {onColumns && (
                  <Pressable accessibilityRole="button" onPress={onColumns}>
                    <FormRow label="Columns" value="Change" separator={!file.unitKnown} />
                  </Pressable>
                )}
              </FormGroup>
            )}
            {unmatched.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => show({ type: 'exercises' })}
                style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}>
                <View style={styles.cardBody}>
                  <Text style={[styles.infoLabel, { color: c.text }]}>New Exercises</Text>
                  <Text style={[styles.cardDetail, { color: c.textSecondary }]} numberOfLines={1}>
                    {unmatched.map((u) => u.name).join(', ')}
                  </Text>
                </View>
                <Text style={[styles.infoValue, { color: c.textSecondary }]}>{unmatched.length.toLocaleString()}</Text>
                <Icon ios="chevron.right" android="chevron_right" size={16} color={c.textSecondary} />
              </Pressable>
            )}
          </View>
        }
        renderItem={({ item }) => {
          if (item.type === 'title') {
            return (
              <View style={styles.titleRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>Workouts</Text>
                {plan.workouts.length > 1 && (
                  <Button
                    title={allKept ? 'Deselect All' : 'Select All'}
                    variant="plain"
                    size="small"
                    onPress={() => onExcluded(allKept ? new Set(plan.workouts.map(importKey)) : new Set())}
                  />
                )}
              </View>
            );
          }
          if (item.type === 'month') {
            return <Text style={[styles.month, { color: c.textSecondary }]}>{item.title}</Text>;
          }
          return (
            <WorkoutRow
              workout={item.workout}
              logged={item.logged}
              selected={!excluded.has(importKey(item.workout))}
              onToggle={() => toggle(item.workout)}
              onOpen={() => show({ type: 'workout', workout: item.workout })}
            />
          );
        }}
      />

      <View
        style={[
          styles.footer,
          { borderTopColor: c.separator, backgroundColor: c.background, paddingBottom: insets.bottom + spacing.md },
        ]}>
        <Button
          title={
            nothingNew
              ? 'Done'
              : kept.length === 0
                ? 'Select Workouts'
                : kept.length === 1
                  ? 'Import 1 Workout'
                  : `Import ${kept.length.toLocaleString()} Workouts`
          }
          disabled={!nothingNew && kept.length === 0}
          onPress={nothingNew ? onDone : onImport}
        />
      </View>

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
            {unmatched.map((u, i) => (
              <SheetRow
                key={u.name}
                title={u.name}
                value={chosenName(u)}
                nested
                separator={i > 0}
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
                separator
                selected={choices.get(nameKey(target.name)) === e.id}
                onPress={() => choose(target, e.id)}
              />
            ))}
          </SheetGroup>
        )}
      </Sheet>
    </View>
  );
}

function HeroStat({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={wide ? styles.heroStatWide : styles.heroStat}>
      <Text style={styles.heroStatLabel}>{label}</Text>
      <Text style={styles.heroStatValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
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
  const c = useColors();
  const sets = workout.exercises.reduce((total, e) => total + e.sets.length, 0);
  const date = new Date(workout.started_at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return (
    <View style={[styles.row, { backgroundColor: c.surface, opacity: logged ? 0.55 : 1 }]}>
      {!logged && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }}
          accessibilityLabel={workout.name}
          hitSlop={12}
          onPress={onToggle}>
          <Icon
            ios={selected ? 'checkmark.circle.fill' : 'circle'}
            android={selected ? 'check_circle' : 'radio_button_unchecked'}
            size={24}
            color={selected ? c.accent : c.textSecondary}
          />
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => [styles.rowBody, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
            {workout.name}
          </Text>
          <Text style={[styles.rowDetail, { color: c.textSecondary }]} numberOfLines={1}>
            {date} · {plural(workout.exercises.length, 'exercise')} · {plural(sets, 'set')}
          </Text>
        </View>
        {logged ? (
          <Text style={[styles.rowDetail, { color: c.textSecondary }]}>Logged</Text>
        ) : (
          <Icon ios="chevron.right" android="chevron_right" size={16} color={c.textSecondary} />
        )}
      </Pressable>
    </View>
  );
}

function WorkoutDetail({ workout, unit }: { workout: ImportedWorkout; unit: Unit }) {
  const c = useColors();
  const { sets, volumeKg } = summarize([workout]);
  const seconds = Math.round((workout.ended_at - workout.started_at) / 1000);
  return (
    <>
      <View style={styles.detailTop}>
        <Text style={[styles.detailDate, { color: c.textSecondary }]}>
          {new Date(workout.started_at).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </Text>
        {workout.notes !== '' && <Text style={[styles.detailDate, { color: c.text }]}>{workout.notes}</Text>}
        <View style={styles.detailStats}>
          {seconds >= 60 && <Stat style={styles.detailStat} label="Time" value={formatHoursMinutes(seconds)} />}
          {volumeKg > 0 && <Stat style={styles.detailStat} label="Volume" value={volumeText(volumeKg, unit)} />}
          <Stat style={styles.detailStat} label="Sets" value={sets.toLocaleString()} />
        </View>
      </View>
      {workout.exercises.map((e, i) => (
        <SheetGroup key={`${i}${e.name}`}>
          <View style={styles.detail}>
            <Text style={[styles.detailName, { color: c.text }]}>{e.name}</Text>
            {e.notes !== '' && <Text style={[styles.rowDetail, { color: c.textSecondary }]}>{e.notes}</Text>}
            <SetRows sets={e.sets} kind={inferKind(e.sets)} unit={unit} stripe={c.sheet} />
          </View>
        </SheetGroup>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  header: { gap: spacing.md },
  hero: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    overflow: 'hidden',
    padding: spacing.md,
    paddingTop: spacing.lg,
    gap: 2,
  },
  heroSource: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 15, fontWeight: '600' },
  heroTitle: { color: '#FFFFFF', fontSize: 30, fontWeight: '700', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  heroRange: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 15 },
  heroStats: { flexDirection: 'row', marginTop: spacing.lg, gap: spacing.md },
  heroStat: { flex: 1, gap: 2 },
  heroStatWide: { gap: 2 },
  heroStatLabel: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 13 },
  heroStatValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  infoLabel: { flex: 1, fontSize: 17 },
  infoValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 60,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  cardBody: { flex: 1, gap: 2 },
  cardDetail: { fontSize: 13 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    minHeight: 32,
  },
  sectionTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2 },
  month: { fontSize: 15, fontWeight: '600', marginTop: spacing.md, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingLeft: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'stretch',
    paddingRight: spacing.md,
  },
  rowText: { flex: 1, gap: 2, paddingVertical: spacing.sm },
  rowTitle: { fontSize: 17, fontWeight: '600' },
  rowDetail: { fontSize: 13, fontVariant: ['tabular-nums'] },
  detailTop: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  detailDate: { fontSize: 15 },
  detailStats: { flexDirection: 'row', marginTop: spacing.sm },
  detailStat: { width: '33%' },
  detail: { padding: spacing.md, gap: spacing.xs },
  detailName: { fontSize: 17, fontWeight: '600', marginBottom: spacing.xs },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
