import { ActivityIndicator, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Ring } from '@/components/ring';
import { hex, spacing, useColors } from '@/constants/theme';

/** A step of the import with nothing to do but wait or leave: centred, one thing at a time. */
function Centered({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.page, { backgroundColor: c.background }]}>
      <View style={styles.center}>{children}</View>
      {footer && <View style={styles.footer}>{footer}</View>}
    </View>
  );
}

export function ImportReading({ name }: { name?: string }) {
  const c = useColors();
  return (
    <Centered>
      <ActivityIndicator size="large" color={c.accent} />
      <Text style={[styles.title, { color: c.text }]}>Reading File</Text>
      {name && (
        <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
          {name}
        </Text>
      )}
    </Centered>
  );
}

export function ImportProgress({ done, total }: { done: number; total: number }) {
  const c = useColors();
  const accent = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].accent;
  return (
    <Centered>
      <Ring progress={total ? done / total : 0} size={176} color={accent} track={c.accentTint}>
        <Text style={[styles.count, { color: c.text }]}>{done.toLocaleString()}</Text>
        <Text style={[styles.of, { color: c.textSecondary }]}>of {total.toLocaleString()}</Text>
      </Ring>
      <Text style={[styles.title, { color: c.text }]}>Importing</Text>
    </Centered>
  );
}

export function ImportDone({
  count,
  onHistory,
  onDone,
}: {
  count: number;
  onHistory: () => void;
  onDone: () => void;
}) {
  const c = useColors();
  const accent = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].accent;
  return (
    <Centered
      footer={
        <>
          <Button title="View History" onPress={onHistory} />
          <Button title="Done" variant="plain" onPress={onDone} />
        </>
      }>
      <Ring progress={1} size={176} color={accent} track={c.accentTint}>
        <Icon ios="checkmark" android="check" size={64} color={accent} />
      </Ring>
      <Text style={[styles.title, { color: c.text }]}>
        {count === 1 ? '1 Workout Imported' : `${count.toLocaleString()} Workouts Imported`}
      </Text>
    </Centered>
  );
}

/** Nothing to import, or it failed: says which, and offers the way on. */
export function ImportProblem({
  title,
  detail,
  action,
  onAction,
}: {
  title: string;
  detail: string;
  action: string;
  onAction: () => void;
}) {
  const c = useColors();
  return (
    <Centered footer={<Button title={action} onPress={onAction} />}>
      <Icon ios="exclamationmark.triangle" android="warning" size={44} color={c.textSecondary} />
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text>
    </Centered>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  footer: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2, textAlign: 'center' },
  detail: { fontSize: 15, textAlign: 'center' },
  count: { fontSize: 38, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  of: { fontSize: 15, fontVariant: ['tabular-nums'] },
});
