import { useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useKeypad } from '@/components/keypad';
import { radius, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { entryText, MAX_TEXT_SCALE, type FieldKind } from '@/lib/keypad';

type Props = {
  /** Unique on the page; Next walks fields in the order the page gives. */
  id: string;
  kind: FieldKind;
  /** The stored value as text ("62.5", "8", "1:30"). */
  value: string;
  placeholder?: string;
  unit: Unit;
  /** Bodyweight's added weight, which goes negative for assisted sets. */
  signed?: boolean;
  /** A line the keypad shows about what's typed. */
  note?: (text: string) => string | null;
  onChange: (text: string) => void;
  done?: boolean;
  /** The set to do next, whose figures are larger. */
  next?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A weight, reps or time field, typed into with the keypad. */
export function SetInput({
  id,
  kind,
  value,
  placeholder = '',
  unit,
  signed = false,
  note,
  onChange,
  done,
  next,
  style,
}: Props) {
  const c = useColors();
  const keypad = useKeypad();
  const view = useRef<ComponentRef<typeof View>>(null);
  const active = keypad.active?.id === id;
  const { register, unregister } = keypad;

  // The keypad reads the field's latest value and handler each time it's used.
  useEffect(() => {
    register(id, { kind, value, placeholder, unit, signed, note, onChange, view });
  });
  useEffect(() => () => unregister(id), [id, unregister]);

  // The keypad's text keeps its hyphen, which it reads back as a number; the field shows a real minus.
  const shown = (active ? entryText(kind, keypad.entry.text) : value).replace('-', '−');
  const selected = active && keypad.entry.fresh && shown !== '';
  const hint = placeholder.replace('-', '−');

  return (
    <Pressable
      ref={view}
      accessibilityRole="button"
      accessibilityLabel={`${kind === 'time' ? 'Time' : kind === 'reps' ? 'Reps' : 'Weight'}, ${shown || hint || 'empty'}`}
      onPressIn={keypad.touchField}
      onPress={() => keypad.activate(id)}
      style={[
        styles.field,
        {
          backgroundColor: done && !active ? 'transparent' : c.inset,
          borderColor: active ? c.accent : 'transparent',
        },
        style,
      ]}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        numberOfLines={1}
        style={[
          styles.text,
          next && styles.next,
          { color: shown ? c.text : c.textSecondary },
          selected && { backgroundColor: c.accentTint },
        ]}>
        {shown || hint}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 34,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  text: {
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    borderRadius: 4,
    paddingHorizontal: 2,
    overflow: 'hidden',
  },
  next: { fontSize: 20 },
});
