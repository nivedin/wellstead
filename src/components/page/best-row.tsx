import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { HEADING_SCALE, PR, words } from '@/components/tabs/parts';

type Props = {
  name: string;
  /** Said more quietly under its name. */
  under?: string;
  record?: boolean;
  figure: string;
  /** There's nothing of it yet. */
  waits?: boolean;
  /** Said under its figure. */
  children?: ReactNode;
};

/** What was done of an exercise, as the one set that says it. */
export function BestRow({ name, under, record = false, figure, waits = false, children }: Props) {
  const paper = usePaper();
  const ink = { color: waits ? paper.faint : paper.ink };
  const quiet = [words.small, { color: paper.dim }];
  return (
    <View accessible style={styles.row}>
      <View style={styles.pair}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.figure, styles.name, ink]}>
          {name}
        </Text>
        {record && <PR />}
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.figure, ink]}>
          {figure}
        </Text>
      </View>
      {(under || children) && (
        <View style={styles.pair}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[quiet, styles.name]}>
            {under}
          </Text>
          {children && (
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[quiet, styles.said]}>
              {children}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 11 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { flex: 1 },
  said: { flexShrink: 1, textAlign: 'right' },
  figure: { fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.45, fontVariant: ['tabular-nums'] },
});
