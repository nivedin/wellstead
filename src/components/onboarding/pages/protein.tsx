import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import type { Unit } from '@/db/types';
import type { Key } from '@/lib/keypad';
import { PAIR, pairTop, type Page } from '@/lib/onboarding/layout';
import type { Spot } from '@/lib/onboarding/pieces';

import { Dial } from '../dial';
import { Said } from '../leaf';
import { Round } from '../round';
import type { Running } from '../use-run';
import { Pad, Types } from './measure';

/** The ring is touched in so large a square, and so much of its middle is the sum. */
const RING = 320;
const SUM = { width: 200, tall: 78, over: 38 };

type Props = {
  page: Page;
  spot: Spot;
  running: Running;
  typing: boolean;
  grams: number;
  /** Grams for each kilogram or pound, and whether only some of those count. */
  rate: number;
  part: boolean;
  unit: Unit;
  onTurn: () => void;
  onAdjust: (way: 1 | -1) => void;
  onType: () => void;
  onKey: (key: Key) => void;
  onWhy: () => void;
};

/** A day's protein: a ring of marks, five grams each, round what it comes to for each kilogram they weigh. */
export function Protein({ page, spot, running, typing, grams, rate, part, unit, onTurn, onAdjust, onType, onKey, onWhy }: Props) {
  const paper = usePaper();
  const { side } = page;
  const { x, y, k } = spot;
  const each = Math.min(1, k);
  return (
    <>
      {!typing && (
        <Dial
          run={running.run}
          dial="protein"
          way="round"
          mark={1 / 60}
          at={{ left: x - (RING / 2) * k, top: y - (RING / 2) * k, width: RING * k, height: RING * k }}
          enabled
          label="Daily protein"
          value={`${grams} grams`}
          onTurn={onTurn}
          onAdjust={onAdjust}
          onType={onType}
        />
      )}
      {typing ? (
        <Said page={page}>{`${grams} grams`}</Said>
      ) : (
        <>
          <Types page={page} onPress={onType} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${rate.toFixed(unit === 'lb' ? 2 : 1)} grams for each ${unit}${part ? ' counted' : ''}`}
            onPress={onWhy}
            style={({ pressed }) => [
              styles.sum,
              { left: x - SUM.width / 2, top: y - SUM.over, transform: [{ scale: each }], opacity: pressed ? 0.55 : 1 },
            ]}>
            <Text allowFontScaling={false} style={[styles.rate, { color: paper.ink }]}>
              {rate.toFixed(unit === 'lb' ? 2 : 1)}
            </Text>
            <View style={styles.for}>
              <Text allowFontScaling={false} style={[styles.words, { color: paper.dim }]}>
                {`g for each ${unit}${part ? ' counted' : ''}`}
              </Text>
              <Icon ios="chevron.right" android="chevron_right" size={13} weight="semibold" color={paper.dim} />
            </View>
          </Pressable>
          <View pointerEvents="box-none" style={[styles.pair, { left: side, right: side, top: pairTop(page) }]}>
            <Round size={PAIR} label="Less protein" onStep={() => onAdjust(-1)} />
            <Round size={PAIR} more label="More protein" onStep={() => onAdjust(1)} />
          </View>
        </>
      )}
      {typing && <Pad page={page} kind="reps" onKey={onKey} />}
    </>
  );
}

const styles = StyleSheet.create({
  sum: { position: 'absolute', width: SUM.width, height: SUM.tall, alignItems: 'center' },
  rate: { fontSize: 52, lineHeight: 54, fontWeight: '700', letterSpacing: -2.08, fontVariant: ['tabular-nums'] },
  for: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  words: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  pair: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
});
