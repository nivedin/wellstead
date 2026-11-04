import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, type StyleProp, type TextStyle } from 'react-native';

import { radius, useColors } from '@/constants/theme';

type Props = {
  /** The stored value as text; the field follows it except while being edited. */
  value: string;
  placeholder?: string;
  keyboardType: 'decimal-pad' | 'number-pad' | 'numbers-and-punctuation';
  onChange: (text: string) => void;
  done?: boolean;
  style?: StyleProp<TextStyle>;
};

export function SetInput({ value, placeholder, keyboardType, onChange, done, style }: Props) {
  const c = useColors();
  const [text, setText] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);

  return (
    <TextInput
      value={text}
      placeholder={placeholder}
      placeholderTextColor={c.textSecondary}
      keyboardType={keyboardType}
      selectTextOnFocus
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      onChangeText={(t) => {
        setText(t);
        onChange(t);
      }}
      style={[styles.input, { color: c.text, backgroundColor: done ? 'transparent' : c.background }, style]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    height: 34,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
    paddingHorizontal: 4,
  },
});
