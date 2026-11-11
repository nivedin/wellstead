import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ColorValue } from 'react-native';

import { Button } from '@/components/button';
import { FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { Sheet, SheetGroup } from '@/components/sheet';
import { Wheel, WHEEL_HEIGHT, WHEEL_ROW } from '@/components/wheel';
import { radius, spacing, useColors } from '@/constants/theme';
import { logBodyWeight } from '@/db/body-weight';
import type { Unit } from '@/db/types';
import { addDays, recentDay, sameTimeOn, startOfDay } from '@/lib/days';
import { fromDisplayWeight, toDisplayWeight } from '@/lib/units';

/** Whole numbers a weight can be set to, by unit. */
export const weightRange = { kg: { from: 20, to: 300 }, lb: { from: 44, to: 660 } };
/** Where the wheels start before the first weight. */
export const startingKg = 70;
const tenths = Array.from({ length: 10 }, (_, i) => String(i));
/** How far back a weight can be logged. */
const DAYS = 14;

/** Logging a weight, for today unless another day is picked, starting from `lastKg`: call `open`, and render `sheet`. */
export function useWeightLog(unit: Unit, lastKg: number | undefined) {
  const [visible, setVisible] = useState(false);

  const sheet = (
    <Sheet visible={visible} onClose={() => setVisible(false)} title="Log Weight" fixed>
      <LogWeight unit={unit} startKg={lastKg ?? startingKg} onSaved={() => setVisible(false)} />
    </Sheet>
  );

  return { open: () => setVisible(true), sheet };
}

function LogWeight({ unit, startKg, onSaved }: { unit: Unit; startKg: number; onSaved: () => void }) {
  const db = useSQLiteContext();
  const c = useColors();
  const kg = useRef(startKg);
  const [today] = useState(() => startOfDay(Date.now()));
  const [day, setDay] = useState(today);

  const save = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await logBodyWeight(db, kg.current, sameTimeOn(day, Date.now()));
    onSaved();
  };

  return (
    <>
      <SheetGroup>
        <Menu
          fill
          title="Date"
          actions={Array.from({ length: DAYS }, (_, i) => addDays(today, -i)).map((each) => ({
            title: recentDay(each, today),
            selected: each === day,
            onPress: () => setDay(each),
          }))}>
          <FormRow label="Date" value={recentDay(day, today)} />
        </Menu>
      </SheetGroup>
      <WeightWheels unit={unit} startKg={startKg} band={c.sheetGroup} onChange={(value) => (kg.current = value)} />
      <Button title="Save" onPress={save} />
    </>
  );
}

/** Two wheels for a weight. `onChange` gets kg, and only once a wheel has moved. */
export function WeightWheels({
  unit,
  startKg,
  band,
  onChange,
}: {
  unit: Unit;
  startKg: number;
  /** The strip behind the selected row. */
  band: ColorValue;
  onChange: (kg: number) => void;
}) {
  const c = useColors();
  const { from, to } = weightRange[unit];
  const wholes = useMemo(() => Array.from({ length: to - from + 1 }, (_, i) => String(from + i)), [from, to]);

  const startTenths = Math.round(toDisplayWeight(startKg, unit) * 10);
  const startWhole = Math.min(to, Math.max(from, Math.floor(startTenths / 10)));
  const [whole, setWhole] = useState(startWhole - from);
  const [tenth, setTenth] = useState(startTenths % 10);

  const report = (wholeIndex: number, tenthIndex: number) => {
    setWhole(wholeIndex);
    setTenth(tenthIndex);
    onChange(fromDisplayWeight(from + wholeIndex + tenthIndex / 10, unit));
  };

  return (
    <View style={styles.wheels}>
      <View style={[styles.band, { backgroundColor: band }]} />
      <Wheel
        label="Whole Number"
        values={wholes}
        index={whole}
        onChange={(i) => report(i, tenth)}
        color={c.text}
        width={96}
      />
      <Text style={[styles.mark, { color: c.text }]}>.</Text>
      <Wheel
        label="Tenths"
        values={tenths}
        index={tenth}
        onChange={(i) => report(whole, i)}
        color={c.text}
        width={40}
        align="left"
      />
      <Text style={[styles.unit, { color: c.text }]}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wheels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: WHEEL_HEIGHT },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: WHEEL_ROW,
    borderRadius: radius.input,
    borderCurve: 'continuous',
  },
  mark: { fontSize: 26, fontWeight: '600', paddingHorizontal: 2 },
  unit: { fontSize: 20, fontWeight: '600', marginLeft: spacing.sm },
});
