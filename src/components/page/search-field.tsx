import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { UNDER } from './page';

/** What a list is searched with. It starts from `start`, and after that belongs to the keyboard. */
export function SearchField({ start = '', onSearch }: { start?: string; onSearch: (text: string) => void }) {
  const c = useColors();
  const paper = usePaper();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Given nothing once it's cleared: Android puts what it was given last back in the field.
  const [given, setGiven] = useState(start);
  const [filled, setFilled] = useState(start !== '');
  const say = (text: string) => {
    setFilled(text !== '');
    onSearch(text);
  };
  return (
    <View style={[styles.field, { backgroundColor: paper.quiet }]}>
      <View pointerEvents="none" style={styles.glass}>
        <Icon ios="magnifyingglass" android="search" size={20} weight="medium" color={paper.dim} />
      </View>
      <TextInput
        ref={input}
        defaultValue={given}
        onChangeText={say}
        placeholder="Search"
        accessibilityLabel="Search"
        placeholderTextColor={paper.dim}
        selectionColor={c.accent}
        keyboardAppearance={paper.dark ? 'dark' : 'light'}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.text, { color: paper.ink }]}
      />
      {filled && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear Search"
          onPress={() => {
            input.current?.clear();
            setGiven('');
            say('');
          }}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
          <Icon ios="xmark.circle.fill" android="cancel" filled size={19} color={paper.dim} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: UNDER,
    borderRadius: UNDER / 2,
    borderCurve: 'continuous',
    overflow: 'hidden',
    flexDirection: 'row',
  },
  glass: { position: 'absolute', left: 16, top: 0, bottom: 0, justifyContent: 'center' },
  // All of the field, so a tap anywhere on it starts to type.
  text: {
    flex: 1,
    height: UNDER,
    paddingLeft: 45,
    paddingRight: 8,
    paddingVertical: 0,
    fontSize: 17,
    letterSpacing: -0.2,
  },
  clear: { width: UNDER, height: UNDER, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
});
