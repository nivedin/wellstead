import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { Wheel, WHEEL_HEIGHT, WHEEL_ROW } from '@/components/wheel';
import { radius, spacing, useColors } from '@/constants/theme';
import { logBodyWeight } from '@/db/body-weight';
import type { Unit } from '@/db/types';
import { fromDisplayWeight, toDisplayWeight } from '@/lib/units';

/** Whole numbers the wheel offers, by unit. */
const range = { kg: { from: 20, to: 300 }, lb: { from: 44, to: 660 } };
/** Where the wheels start before the first weight. */
const startingKg = 70;
const tenths = Array.from({ length: 10 }, (_, i) => String(i));

/** Logging today's weight, starting from `lastKg`: call `open`, and render `sheet`. */
export function useWeightLog(unit: Unit, lastKg: number | undefined) {
  const [visible, setVisible] = useState(false);

  const sheet = (
    <Sheet visible={visible} onClose={() => setVisible(false)} title="Log Weight" fixed>
      <WeightWheels unit={unit} startKg={lastKg ?? startingKg} onSaved={() => setVisible(false)} />
    </Sheet>
  );

  return { open: () => setVisible(true), sheet };
}

function WeightWheels({ unit, startKg, onSaved }: { unit: Unit; startKg: number; onSaved: () => void }) {
  const db = useSQLiteContext();
  const c = useColors();
  const { from, to } = range[unit];
  const wholes = useMemo(() => Array.from({ length: to - from + 1 }, (_, i) => String(from + i)), [from, to]);

  const startTenths = Math.round(toDisplayWeight(startKg, unit) * 10);
  const startWhole = Math.min(to, Math.max(from, Math.floor(startTenths / 10)));
  const [whole, setWhole] = useState(startWhole - from);
  const [tenth, setTenth] = useState(startTenths % 10);

  const save = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await logBodyWeight(db, fromDisplayWeight(from + whole + tenth / 10, unit));
    onSaved();
  };

  return (
    <>
      <View style={styles.wheels}>
        <View style={[styles.band, { backgroundColor: c.sheetGroup }]} />
        <Wheel label="Whole Number" values={wholes} index={whole} onChange={setWhole} color={c.text} width={96} />
        <Text style={[styles.mark, { color: c.text }]}>.</Text>
        <Wheel label="Tenths" values={tenths} index={tenth} onChange={setTenth} color={c.text} width={40} align="left" />
        <Text style={[styles.unit, { color: c.text }]}>{unit}</Text>
      </View>
      <Button title="Save" onPress={save} />
    </>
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
