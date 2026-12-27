import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import type { Offer } from '@/lib/use-offers';

import { useLines, words } from './parts';
import { TabSheet } from './tab-sheet';

type Props = {
  title: string;
  offers: Offer[];
  /** The chosen one, and which came to be. */
  front: number;
  onFront: (i: number) => void;
  onNew: () => void;
};

/** Every workout by name in a sheet, to go straight to one; and what opens it. */
export function useWorkoutNames({ title, offers, front, onFront, onNew }: Props): [open: () => void, sheet: ReactNode] {
  const paper = usePaper();
  const lines = useLines();
  const [visible, setVisible] = useState(false);
  // What it opens waits till it's gone.
  const after = useRef<(() => void) | undefined>(undefined);
  const close = (then?: () => void) => {
    after.current = then;
    setVisible(false);
  };

  const sheet = (
    <TabSheet
      visible={visible}
      title={title}
      onClose={() => close()}
      onClosed={() => {
        const then = after.current;
        after.current = undefined;
        then?.();
      }}>
      {offers.map(({ template, name, size, last }, i) => {
        const facts = [size, last].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={template?.id ?? 'new'}
            accessibilityRole="button"
            accessibilityState={{ selected: i === front && template !== null }}
            accessibilityLabel={[name, facts].filter(Boolean).join(', ')}
            onPress={() => {
              if (template) onFront(i);
              close(template ? undefined : onNew);
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            {!template && <Icon ios="plus" android="add" size={19} weight="medium" color={paper.dim} />}
            <View style={styles.said}>
              <Text numberOfLines={lines} style={[words.text, template && words.strong, { color: template ? paper.ink : paper.dim }]}>
                {name}
              </Text>
              {facts !== '' && (
                <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
                  {facts}
                </Text>
              )}
            </View>
            {i === front && template && <Icon ios="checkmark" android="check" size={20} weight="semibold" color={paper.ink} />}
          </Pressable>
        );
      })}
    </TabSheet>
  );
  return [() => setVisible(true), sheet];
}

const styles = StyleSheet.create({
  row: { minHeight: 68, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  said: { flex: 1 },
  pressed: { opacity: 0.55 },
});
