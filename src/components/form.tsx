import { createContext, isValidElement, use, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
  type ColorValue,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { Icon, type IconName } from '@/components/icon';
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

/** Whether a row is on a card, where it has a picture before it and a line over it. */
const Carded = createContext(false);

/** What stands for a row on a card: an icon, or a mark in its own colours. */
export type Mark = (IconName & { filled?: boolean }) | ReactElement;

/** What can be set of one kind, on a card: its heading over that, and a row for each. */
export function FormCard({
  title,
  foot,
  style,
  children,
}: {
  title?: string;
  /** What's said under it, in small print. */
  foot?: ReactNode;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const paper = usePaper();
  return (
    <View style={[styles.kind, title === undefined && styles.untitled, style]}>
      {title !== undefined && (
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[words.small, words.strong, styles.over, { color: paper.dim }]}>
          {title}
        </Text>
      )}
      <View style={[styles.card, { backgroundColor: paper.sheet }]}>
        <Carded value>
          <View style={styles.rows}>{children}</View>
        </Carded>
      </View>
      {foot}
    </View>
  );
}

/** A row as wide as what it's on, with what stands for it and the line that parts it from the one over it. */
export function FormLine({
  icon,
  color,
  wide,
  children,
}: {
  icon?: Mark;
  /** The icon's, where that isn't the text's own. */
  color?: ColorValue;
  wide?: boolean;
  children: ReactNode;
}) {
  const paper = usePaper();
  const carded = use(Carded);
  if (!carded) return <View style={[styles.row, wide && styles.wide]}>{children}</View>;
  return (
    <View style={[styles.row, styles.onCard]}>
      <View style={[styles.line, !icon && styles.whole, { backgroundColor: paper.line }]} />
      {icon && (
        <View style={styles.icon}>
          {isValidElement(icon) ? icon : <Icon {...(icon as Exclude<Mark, ReactElement>)} size={ICON} color={color ?? paper.ink} />}
        </View>
      )}
      {children}
    </View>
  );
}

type RowProps = {
  label: string;
  /** Said more quietly under it. */
  detail?: string;
  icon?: Mark;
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
  detail,
  icon,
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
  const color = destructive ? c.destructive : paper.ink;
  const row = (
    <FormLine icon={icon} color={color} wide={wide}>
      <Beside value={busy ? undefined : value} style={[lit && words.strong, { color: lit ? c.accent : paper.dim }]}>
        <Labelled {...{ label, detail, color }} />
      </Beside>
      {busy ? (
        <ActivityIndicator color={paper.dim} />
      ) : role === 'link' ? (
        <Leaves />
      ) : page ? (
        <Opens />
      ) : (
        value !== undefined && <Chooses />
      )}
    </FormLine>
  );
  if (!onPress) return row;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={[label, detail, value].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      {row}
    </Pressable>
  );
}

/** What a row's set to: beside what it is, or under it where the phone's text is so large that one would break the other. */
function Beside({ value, style, children }: { value?: string; style: StyleProp<TextStyle>; children: ReactNode }) {
  const under = useWindowDimensions().fontScale > 1.5;
  if (value === undefined) return children;
  const said = (
    <Text numberOfLines={2} style={[words.text, !under && styles.value, style]}>
      {value}
    </Text>
  );
  if (!under) {
    return (
      <>
        {children}
        {said}
      </>
    );
  }
  return (
    <View style={styles.label}>
      {children}
      {said}
    </View>
  );
}

/** What a row is, and what's said under that. */
export function Labelled({ label, detail, color }: { label: string; detail?: string; color: ColorValue }) {
  const paper = usePaper();
  if (!detail) return <Text style={[words.text, styles.label, { color }]}>{label}</Text>;
  return (
    <View style={styles.label}>
      <Text style={[words.text, { color }]}>{label}</Text>
      <Text numberOfLines={1} style={[words.small, { color: paper.dim }]}>
        {detail}
      </Text>
    </View>
  );
}

type FactProps = {
  label: string;
  icon?: Mark;
  value: string;
  /** Which of the two is what's being said: the other stands back. */
  told?: 'label' | 'value';
  /** It opens more. */
  onPress?: () => void;
};

/** Something and its figure, only to be read. */
export function FormFact({ label, icon, value, told = 'value', onPress }: FactProps) {
  const paper = usePaper();
  const row = (
    <FormLine icon={icon}>
      <Beside value={value} style={{ color: told === 'value' ? paper.ink : paper.dim }}>
        <Text style={[words.text, styles.label, { color: told === 'label' ? paper.ink : paper.dim }]}>{label}</Text>
      </Beside>
      {onPress && <Opens />}
    </FormLine>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${label}, ${value}`}>
        {row}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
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

/** At the end of a row that opens something, of one that's chosen from a menu, and of one that leaves the app. */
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
function Leaves() {
  const paper = usePaper();
  return (
    <View style={styles.mark}>
      <Icon ios="arrow.up.right" android="arrow_outward" size={14} weight="semibold" color={paper.faint} />
    </View>
  );
}

/** What went wrong with the row above it. */
export function FormError({ text }: { text: string }) {
  const c = useColors();
  const carded = use(Carded);
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[words.small, styles.error, carded && styles.wrong, { color: c.destructive }]}>
      {text}
    </Text>
  );
}

/** A label with text to edit on the right, saved as it changes. */
export function FormText({
  label,
  icon,
  value,
  onChange,
}: {
  label: string;
  icon?: Mark;
  value: string;
  onChange: (value: string) => unknown;
}) {
  const c = useColors();
  const paper = usePaper();
  return (
    <FormLine icon={icon}>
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
    </FormLine>
  );
}

type SwitchProps = {
  label: string;
  icon?: Mark;
  /** Under it: what turning it on gives, or what it changes. */
  detail?: ReactNode;
  /** The same, aloud, where it isn't plain text. */
  said?: string;
  value: boolean;
  onChange: (value: boolean) => void;
};

const android = process.env.EXPO_OS === 'android';

/** A label with an on/off switch. */
export function FormSwitch({ label, icon, detail, said, value, onChange }: SwitchProps) {
  const c = useColors();
  const paper = usePaper();
  const more = said ?? (typeof detail === 'string' ? detail : undefined);
  return (
    <FormLine icon={icon}>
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
        // Off as Android has it, but said: left out, it stays as the app began, white on white once the phone's gone light.
        trackColor={{
          true: paper.dark ? c.accent : c.accentFill,
          ...(android && { false: `rgba(${paper.dark ? '255, 255, 255' : '0, 0, 0'}, 0.3)` }),
        }}
        thumbColor={android ? c.onAccent : undefined}
      />
    </FormLine>
  );
}

/** How far what's on a card stands from its sides, how large an icon there is and the room it has, and where its words start. */
const SIDE = 16;
const ICON = 20;
const ROOM = 24;
const WORDS = SIDE + ROOM + 14;

const styles = StyleSheet.create({
  kind: { marginTop: 32, paddingHorizontal: EDGE },
  untitled: { marginTop: 24 },
  over: { marginBottom: 10, marginLeft: SIDE },
  card: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden' },
  // The first row's line is just past the card's edge.
  rows: { marginTop: -StyleSheet.hairlineWidth },
  onCard: { paddingHorizontal: SIDE, gap: 14 },
  line: { position: 'absolute', top: 0, left: WORDS, right: 0, height: StyleSheet.hairlineWidth },
  whole: { left: SIDE },
  icon: { width: ROOM, alignItems: 'center' },
  wrong: { paddingLeft: WORDS, paddingRight: SIDE },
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
