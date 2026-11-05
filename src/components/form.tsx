import type { ReactNode } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';

/** A rounded group of rows, as in Settings. */
export function FormGroup({ title, children }: { title?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.wrap}>
      {title && <Text style={[styles.title, { color: c.textSecondary }]}>{title}</Text>}
      <View style={[styles.group, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

/** A label on the left and the current value on the right, opening a menu. */
export function FormRow({
  label,
  value,
  separator,
  destructive,
}: {
  label: string;
  value?: string;
  separator?: boolean;
  destructive?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.row, separator && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }]}>
      <Text style={[styles.label, { color: destructive ? c.destructive : c.text }]}>{label}</Text>
      {value !== undefined && (
        <>
          <Text style={[styles.value, { color: c.textSecondary }]}>{value}</Text>
          <Icon ios="chevron.up.chevron.down" android="unfold_more" size={14} color={c.textSecondary} />
        </>
      )}
    </View>
  );
}

/** A label with text to edit on the right, saved when editing ends. */
export function FormText({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        defaultValue={value}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={40}
        returnKeyType="done"
        selectionColor={c.accent}
        onEndEditing={(e) => onChange(e.nativeEvent.text.trim())}
        style={[styles.text, { color: c.textSecondary }]}
      />
    </View>
  );
}

/** A label with an on/off switch. */
export function FormSwitch({
  label,
  value,
  onChange,
  separator,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  separator?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.row, separator && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }]}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        style={styles.switch}
        onValueChange={onChange}
        trackColor={{ true: c.accentFill }}
        thumbColor={process.env.EXPO_OS === 'android' ? '#FFFFFF' : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // React Native's iOS Switch defaults to flex-start, which beats the row's centering.
  switch: { alignSelf: 'center' },
  wrap: { gap: spacing.sm },
  title: { fontSize: 13, fontWeight: '600', marginLeft: spacing.md, textTransform: 'uppercase' },
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.md },
  label: { flex: 1, fontSize: 17 },
  value: { fontSize: 17 },
  text: { flex: 1, fontSize: 17, textAlign: 'right', paddingVertical: spacing.sm },
});
