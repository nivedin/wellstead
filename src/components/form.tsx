import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { SavedInput } from '@/components/saved-input';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';

/** What can be set of one kind: its heading, and a row for each, on the page itself. */
export function FormGroup({
  title,
  style,
  children,
}: {
  title?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const paper = usePaper();
  return (
    <View style={[styles.group, style]}>
      {title && (
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[styles.title, { color: paper.ink }]}>
          {title}
        </Text>
      )}
      {children}
    </View>
  );
}

type RowProps = {
  label: string;
  value?: string;
  destructive?: boolean;
  /** Shows it working in place of the value. */
  busy?: boolean;
  /** It opens something more; a value without this is chosen from a menu, or in a sheet. */
  page?: boolean;
  disabled?: boolean;
  /** Higher, where there are only a few. */
  wide?: boolean;
  /** What it's set to is what's lit in the picture over it. */
  lit?: boolean;
  /** Left out where the row is what opens a menu. */
  onPress?: () => void;
  role?: 'button' | 'link';
};

/** What it is on the left, and what it's set to on the right. */
export function FormRow({
  label,
  value,
  destructive,
  busy,
  page,
  disabled,
  wide,
  lit,
  onPress,
  role = 'button',
}: RowProps) {
  const c = useColors();
  const paper = usePaper();
  const row = (
    <>
      <Text style={[words.text, styles.label, { color: destructive ? c.destructive : paper.ink }]}>{label}</Text>
      {busy ? (
        <ActivityIndicator color={paper.dim} />
      ) : (
        <>
          {value !== undefined && (
            <Text
              numberOfLines={2}
              style={[words.text, styles.value, lit && words.strong, { color: lit ? c.accent : paper.dim }]}>
              {value}
            </Text>
          )}
          {page ? <Opens /> : value !== undefined && <Chooses />}
        </>
      )}
    </>
  );
  if (!onPress) return <View style={[styles.row, wide && styles.wide]}>{row}</View>;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={value === undefined ? label : `${label}, ${value}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, wide && styles.wide, pressed && styles.pressed]}>
      {row}
    </Pressable>
  );
}

/** One of several things to have or not. */
export function FormCheck({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={[words.text, styles.label, { color: on ? paper.ink : paper.dim }]}>{label}</Text>
      {on && <Icon ios="checkmark" android="check" size={20} weight="semibold" color={paper.ink} />}
    </Pressable>
  );
}

type FactProps = {
  label: string;
  value: string;
  /** Which of the two is what's being said: the other stands back. */
  told?: 'label' | 'value';
  /** It opens more. */
  onPress?: () => void;
};

/** Something and its figure, only to be read. */
export function FormFact({ label, value, told = 'value', onPress }: FactProps) {
  const paper = usePaper();
  const row = (
    <>
      <Text style={[words.text, styles.label, { color: told === 'label' ? paper.ink : paper.dim }]}>{label}</Text>
      <Text style={[words.text, styles.value, { color: told === 'value' ? paper.ink : paper.dim }]}>{value}</Text>
      {onPress && <Opens />}
    </>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.row}>
        {row}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {row}
    </Pressable>
  );
}

/** A day of the week and the workout it's for: chosen from a menu, or only to be read. */
export function FormDay({ day, workout, chooses = false }: { day: string; workout?: string; chooses?: boolean }) {
  const paper = usePaper();
  return (
    <View accessible={!chooses} style={styles.row}>
      <Text style={[words.text, { color: paper.dim }]}>{day}</Text>
      <Text
        numberOfLines={2}
        style={[
          words.text,
          styles.workout,
          workout !== undefined && styles.planned,
          { color: workout === undefined ? paper.dim : paper.ink },
        ]}>
        {workout ?? 'Rest'}
      </Text>
      {chooses && <Chooses />}
    </View>
  );
}

/** At the end of a row that opens something, and of one that's chosen from a menu. */
export function Opens() {
  const paper = usePaper();
  return (
    <View style={styles.mark}>
      <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />
    </View>
  );
}
export function Chooses() {
  const paper = usePaper();
  return (
    <View style={styles.mark}>
      <Icon ios="chevron.up.chevron.down" android="unfold_more" size={15} weight="semibold" color={paper.faint} />
    </View>
  );
}

/** What went wrong with the row above it. */
export function FormError({ text }: { text: string }) {
  const c = useColors();
  return (
    <Text accessibilityLiveRegion="polite" style={[words.small, styles.error, { color: c.destructive }]}>
      {text}
    </Text>
  );
}

/** A label with text to edit on the right, saved as it changes. */
export function FormText({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => unknown;
}) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View style={styles.row}>
      <Text style={[words.text, { color: paper.ink }]}>{label}</Text>
      <SavedInput
        accessibilityLabel={label}
        value={value}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={40}
        returnKeyType="done"
        selectionColor={c.accent}
        onSave={(text) => onChange(text.trim())}
        style={[styles.text, { color: paper.dim }]}
      />
    </View>
  );
}

type SwitchProps = {
  label: string;
  /** Under it: what turning it on gives, or what it changes. */
  detail?: ReactNode;
  /** The same, aloud, where it isn't plain text. */
  said?: string;
  value: boolean;
  onChange: (value: boolean) => void;
};

/** A label with an on/off switch. */
export function FormSwitch({ label, detail, said, value, onChange }: SwitchProps) {
  const c = useColors();
  const paper = usePaper();
  const more = said ?? (typeof detail === 'string' ? detail : undefined);
  return (
    <View style={styles.row}>
      {detail === undefined ? (
        <Text style={[words.text, styles.label, { color: paper.ink }]}>{label}</Text>
      ) : (
        <View style={styles.label}>
          <Text style={[words.text, { color: paper.ink }]}>{label}</Text>
          <Text style={[words.text, { color: paper.dim }]}>{detail}</Text>
        </View>
      )}
      <Switch
        accessibilityLabel={more ? `${label}, ${more}` : label}
        value={value}
        style={styles.switch}
        onValueChange={onChange}
        trackColor={{ true: paper.dark ? c.accent : c.accentFill }}
        thumbColor={process.env.EXPO_OS === 'android' ? c.onAccent : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: 44, paddingHorizontal: EDGE },
  title: { marginBottom: 14, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  wide: { minHeight: 64 },
  pressed: { opacity: 0.55 },
  workout: { flex: 1, textAlign: 'right' },
  planned: { fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  label: { flexShrink: 1, flexGrow: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  mark: { width: 18, marginLeft: -4, alignItems: 'center' },
  // React Native's iOS Switch defaults to flex-start, which beats the row's centering.
  switch: { alignSelf: 'center' },
  error: { paddingBottom: 10, marginTop: -4 },
  // As tall as the row, so a tap anywhere beside the label starts to type.
  text: { flex: 1, minHeight: 56, marginVertical: -8, fontSize: 17, letterSpacing: -0.2, textAlign: 'right' },
});
