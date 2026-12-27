import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Keys } from '@/components/one/pad';
import { usePaper } from '@/components/one/paper';
import type { FieldKind, Key } from '@/lib/keypad';
import { LINE } from '@/lib/table/place';

type Props = {
  kind: FieldKind;
  /** How high a row of them is. */
  row: number;
  /** What it says to go on to the next number. Null after the last, with nowhere to go. */
  next: string | null;
  onKey: (key: Key) => void;
  onNext: () => void;
  onHide: () => void;
  /** Said of what's typed, over them. */
  children?: ReactNode;
};

/** The keys a number in a table is typed with, and over them the ways out: put away, or on to the next one. */
export function TypingKeys({ kind, row, next, onKey, onNext, onHide, children }: Props) {
  const paper = usePaper();
  // What's between them stays in the middle, however long the word at the right is.
  const edge = [styles.edge, next !== null && next.length > 6 && styles.wide];
  return (
    <>
      <View style={styles.over}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide Keypad"
          hitSlop={{ left: MARGIN }}
          onPress={() => {
            Haptics.selectionAsync();
            onHide();
          }}
          style={({ pressed }) => [edge, { opacity: pressed ? 0.5 : 1 }]}>
          <Icon ios="keyboard.chevron.compact.down" android="keyboard_hide" size={23} color={paper.dim} />
        </Pressable>
        <View style={styles.between}>{children}</View>
        <View style={edge}>
          {next !== null && (
            <Pressable
              accessibilityRole="button"
              hitSlop={{ right: MARGIN }}
              onPress={onNext}
              style={({ pressed }) => [styles.next, { opacity: pressed ? 0.5 : 1 }]}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.nextText, { color: paper.ink }]}>
                {next}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
      <Keys kind={kind} row={row} onKey={onKey} />
    </>
  );
}

/** Beside them, out to the edge of the screen. */
const MARGIN = 20;

const styles = StyleSheet.create({
  over: { height: LINE + 4, flexDirection: 'row' },
  edge: { width: 64, height: LINE, justifyContent: 'center' },
  wide: { width: 80 },
  between: { flex: 1, height: LINE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  next: { height: LINE, alignItems: 'flex-end', justifyContent: 'center' },
  nextText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
});
