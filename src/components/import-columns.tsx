import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { FormGroup, FormRow } from '@/components/form';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { words } from '@/components/tabs/parts';
import type { Unit } from '@/db/types';
import {
  canParse,
  dateOrderOf,
  parseMapped,
  unitOfHeader,
  type ColumnMap,
  type DateOrder,
  type Field,
} from '@/lib/csv-columns';

export type ColumnChoice = { map: ColumnMap; unit: Unit; dateOrder: DateOrder };

type Props = {
  header: string[];
  rows: string[][];
  initial: ColumnChoice;
  onContinue: (choice: ColumnChoice) => void;
};

const titles: Record<Field, string> = {
  date: 'Date',
  exercise: 'Exercise',
  weight: 'Weight',
  reps: 'Reps',
  seconds: 'Time',
  workout: 'Workout Name',
  sets: 'Sets',
  rpe: 'RPE',
  tag: 'Set Type',
  unit: 'Unit',
  notes: 'Notes',
  length: 'Workout Length',
};

const needed: Field[] = ['date', 'exercise'];
const measures: Field[] = ['weight', 'reps', 'seconds'];
const extras: Field[] = ['workout', 'sets', 'rpe', 'tag', 'unit', 'notes'];

/** Matches a CSV we don't recognise to what a workout records. The matches start as our best guess. */
export function ImportColumns({ header, rows, initial, onContinue }: Props) {
  const paper = usePaper();
  const [map, setMap] = useState(initial.map);
  const [chosenUnit, setChosenUnit] = useState(initial.unit);
  const [chosenOrder, setChosenOrder] = useState(initial.dateOrder);
  const [field, setField] = useState<Field | null>(null);
  const [open, setOpen] = useState(false);

  const dates = useMemo(() => (map.date == null ? [] : rows.map((r) => r[map.date!] ?? '')), [rows, map.date]);
  const provenOrder = useMemo(() => dateOrderOf(dates), [dates]);
  const dateOrder = provenOrder ?? chosenOrder;
  const headerUnit = map.weight == null ? null : unitOfHeader(header[map.weight]);
  const unit = headerUnit ?? chosenUnit;
  const askUnit = map.weight != null && map.unit == null && headerUnit == null;

  const result = useMemo(
    () => (canParse(map) ? parseMapped(rows, map, { unit, dateOrder }) : null),
    [rows, map, unit, dateOrder],
  );
  const count = result?.workouts.length ?? 0;

  /** Sample values from a column, so columns with unhelpful names can be told apart. */
  const sample = (index: number) => rows.find((r) => r[index]?.trim())?.[index]?.trim() ?? '';
  const ambiguous = dates.find((d) => d.trim()) ?? '';

  const choose = (index: number | null) => {
    const next = { ...map };
    // A column does one job.
    for (const f of Object.keys(next) as Field[]) if (next[f] === index) delete next[f];
    if (index == null) delete next[field!];
    else next[field!] = index;
    setMap(next);
    setOpen(false);
  };

  const row = (f: Field) => {
    const column = map[f];
    return (
      <FormRow
        key={f}
        label={titles[f]}
        value={column !== undefined ? header[column] : needed.includes(f) ? 'Choose' : 'None'}
        onPress={() => {
          setField(f);
          setOpen(true);
        }}
      />
    );
  };

  const orderTitle = (order: DateOrder) => {
    const m = /^(\d{1,2})[/.-](\d{1,2})/.exec(ambiguous.trim());
    if (!m) return order === 'dmy' ? 'Day First' : 'Month First';
    const date = order === 'dmy' ? new Date(2001, +m[2] - 1, +m[1]) : new Date(2001, +m[1] - 1, +m[2]);
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  };

  return (
    <Page
      over
      leave="close"
      title="Match Columns"
      foot={
        <>
          {result != null && result.skippedRows > 0 && (
            <Text style={[words.text, styles.note, { color: paper.dim }]}>
              {result.skippedRows.toLocaleString()} of {rows.length.toLocaleString()} rows can’t be read
            </Text>
          )}
          <GoButton
            kind="review"
            title={
              count === 1
                ? 'Review 1 Workout'
                : count > 0
                  ? `Review ${count.toLocaleString()} Workouts`
                  : 'No Workouts Found'
            }
            disabled={count === 0}
            onPress={() => onContinue({ map, unit, dateOrder })}
          />
        </>
      }>
      <PageScroll>
        <PageHeading title="Match Columns" />
        <FormGroup style={styles.first}>{needed.map(row)}</FormGroup>
        <FormGroup style={styles.next}>{measures.map(row)}</FormGroup>
        {(provenOrder == null || askUnit) && (
          <FormGroup style={styles.next}>
            {provenOrder == null && (
              <FormRow
                label={ambiguous.trim().split(/[ T]/)[0]}
                value={orderTitle(dateOrder)}
                onPress={() => setChosenOrder(chosenOrder === 'dmy' ? 'mdy' : 'dmy')}
              />
            )}
            {askUnit && (
              <FormRow
                label="Weights In"
                value={chosenUnit}
                onPress={() => setChosenUnit(chosenUnit === 'kg' ? 'lb' : 'kg')}
              />
            )}
          </FormGroup>
        )}
        <FormGroup style={styles.next}>{extras.map(row)}</FormGroup>
      </PageScroll>

      <Sheet visible={open} onClose={() => setOpen(false)} title={field ? titles[field] : undefined}>
        <SheetGroup>
          <SheetRow title="None" selected={field != null && map[field] == null} onPress={() => choose(null)} />
          {header.map((name, i) => (
            <SheetRow
              key={`${i}${name}`}
              title={name || `Column ${i + 1}`}
              value={sample(i)}
              selected={field != null && map[field] === i}
              onPress={() => choose(i)}
            />
          ))}
        </SheetGroup>
      </Sheet>
    </Page>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 14 },
  next: { marginTop: 28 },
  note: { marginBottom: 14, textAlign: 'center' },
});
