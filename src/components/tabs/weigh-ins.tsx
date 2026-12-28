import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import type { BodyWeight, Unit } from '@/db/types';
import { formatDay, recentDay } from '@/lib/days';
import { formatWeight } from '@/lib/units';
import { changeOver, changeWindow, formatWeightChange, weightChange } from '@/lib/weight-change';

import { RoundButton, words } from './parts';
import { Thread } from './thread';

/** Days the change of weight is over, as on its own page. */
const DAYS = 30;
/** Under 0.8% apart is drawn as a small change. */
const LEAST = 0.008;

type Props = {
  /** Newest first. */
  entries: BodyWeight[];
  unit: Unit;
  today: number;
  width: number;
  onLog: () => void;
};

/** The latest weigh-in, and the days it took to get there: a finger along them reads each. */
export function WeighIns({ entries, unit, today, width, onLog }: Props) {
  const paper = usePaper();
  const [read, setRead] = useState<number | null>(null);
  const days = useMemo(() => changeWindow(entries, DAYS), [entries]);
  const points = useMemo(() => days.map((e) => ({ at: e.logged_at, value: e.kg })), [days]);
  if (days.length === 0) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Log Weight" onPress={onLog} style={({ pressed }) => [styles.none, pressed && styles.pressed]}>
        <View style={[styles.round, { backgroundColor: paper.quiet }]}>
          <Icon ios="plus" android="add" size={24} weight="medium" color={paper.ink} />
        </View>
        <Text style={[words.text, words.strong, { color: paper.ink }]}>Log Weight</Text>
      </Pressable>
    );
  }

  const latest = days[days.length - 1];
  const change = weightChange(entries, DAYS);
  const one = read === null ? undefined : days[read];
  const detail = one
    ? formatDay(one.logged_at, today)
    : change != null
      ? `${formatWeightChange(change, unit)} ${changeOver(days, DAYS, today)}`
      : recentDay(latest.logged_at, today);
  const figure = formatWeight((one ?? latest).kg, unit);
  return (
    <>
      <View style={styles.latest}>
        <View accessible accessibilityLabel={`${figure} ${unit}, ${detail}`} style={styles.said}>
          <View style={styles.weighed}>
            <Text allowFontScaling={false} style={[styles.figure, { color: paper.ink }]}>
              {figure}
            </Text>
            <Text allowFontScaling={false} style={[words.text, { color: paper.dim }]}>
              {unit}
            </Text>
          </View>
          <Text style={[words.text, styles.detail, { color: paper.dim }]}>{detail}</Text>
        </View>
        <RoundButton icon={{ ios: 'plus', android: 'add' }} label="Log Weight" onPress={onLog} style={styles.log} />
      </View>
      {days.length > 1 && (
        <Thread
          points={points}
          width={width}
          height={92}
          least={LEAST}
          from={formatWeight(days[0].kg, unit)}
          read={one ? read : null}
          onRead={setRead}
          label="Body Weight"
          say={(i) => `${formatDay(days[i].logged_at, today)}, ${formatWeight(days[i].kg, unit)} ${unit}`}
          style={styles.line}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  latest: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  said: { flexShrink: 1 },
  weighed: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginLeft: -3 },
  // Its line is the font's own height, which both platforms place alike.
  figure: { fontSize: 76, lineHeight: 91, marginTop: -11, marginBottom: -11, fontWeight: '700', letterSpacing: -3.4, fontVariant: ['tabular-nums'] },
  detail: { marginTop: 12 },
  log: { marginTop: 4 },
  line: { marginTop: 12 },
  none: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  pressed: { opacity: 0.55 },
  round: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
});
