import type { ReactNode } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { useColors } from '@/constants/theme';

import { usePaper } from './one/paper';

type Props = {
  title: string;
  /** A line under it: what turning it on gives, or what changes. */
  detail?: ReactNode;
  /** What a screen reader says of the detail, when that isn't plain text. */
  said?: string;
  value: boolean;
  onChange: (on: boolean) => void;
};

/** A name, a line under it, and its switch, on the page itself. */
export function SwitchRow({ title, detail, said, value, onChange }: Props) {
  const paper = usePaper();
  const c = useColors();
  return (
    <View style={styles.row}>
      <View style={styles.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[styles.title, { color: paper.ink }]}>{title}</Text>
        {detail !== undefined && <Text style={[styles.detail, { color: paper.dim }]}>{detail}</Text>}
      </View>
      <Switch
        accessibilityLabel={[title, said ?? (typeof detail === 'string' ? detail : undefined)].filter(Boolean).join(', ')}
        value={value}
        style={styles.switch}
        onValueChange={onChange}
        trackColor={{ true: c.accentFill }}
        thumbColor={process.env.EXPO_OS === 'android' ? c.onAccent : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, paddingVertical: 8 },
  text: { flex: 1 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  detail: { fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'] },
  // React Native's iOS Switch defaults to flex-start, which beats the row's centering.
  switch: { alignSelf: 'center' },
});
