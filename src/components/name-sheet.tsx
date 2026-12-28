import { Stack } from 'expo-router';
import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { useWindowInsets } from '@/lib/window-insets';

type Props = Pick<ComponentProps<typeof TextInput>, 'autoCorrect'> & {
  /** What's being named. */
  title: string;
  /** What it's called so far. */
  name?: string;
  /** What's typed, said aloud and in its place till it is. */
  label: string;
  /** What the button does with what's typed. */
  action: (name: string) => string;
  onSave: (name: string) => Promise<unknown>;
  /** What's beside it, by what's typed so far. */
  picture?: (name: string) => ReactNode;
};

/** A sheet as high as what's on it, that asks what something's called. */
export function NameSheet({ title, name = '', label, action, onSave, autoCorrect, picture }: Props) {
  const c = useColors();
  const paper = usePaper();
  const insets = useWindowInsets();
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? name;

  // Return and the button, or two taps, save it once.
  const saving = useRef(false);
  const save = async () => {
    if (saving.current || !value.trim()) return;
    saving.current = true;
    await onSave(value);
  };

  return (
    <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + OVER_KEYS, EDGE) }]}>
      {/* The sheet's own colour, so its rounded corners show. */}
      <Stack.Screen options={{ contentStyle: { backgroundColor: paper.sheet } }} />
      <View style={[styles.grabber, { backgroundColor: paper.off }]} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
        {title}
      </Text>
      <View style={styles.beside}>
        {picture?.(value)}
        <View style={styles.field}>
        {/* Not the input's own, which iOS cuts the top off at this size. */}
        {value === '' && (
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no"
            maxFontSizeMultiplier={HEADING_SCALE}
            style={[styles.name, styles.hint, { color: paper.faint }]}>
            {label}
          </Text>
        )}
        <TextInput
          value={value}
          onChangeText={setTyped}
          accessibilityLabel={label}
          selectionColor={c.accent}
          keyboardAppearance={paper.dark ? 'dark' : 'light'}
          autoFocus
          selectTextOnFocus
          autoCapitalize="words"
          autoCorrect={autoCorrect}
          returnKeyType="done"
          onSubmitEditing={save}
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[styles.name, { color: paper.ink }]}
        />
        </View>
      </View>
      <GoButton kind="save" title={action(value.trim())} disabled={!value.trim()} onPress={save} />
    </View>
  );
}

/** On Android the keyboard comes up over the room for the phone's own bar: so much more is seen between the two. */
const OVER_KEYS = process.env.EXPO_OS === 'android' ? 14 : 6;

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: EDGE },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 10, marginBottom: 22 },
  beside: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2, marginBottom: 30 },
  field: { flex: 1 },
  hint: { position: 'absolute', left: 0, top: 0, pointerEvents: 'none' },
  name: {
    // Android has its own room round what's typed.
    padding: 0,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -1.1,
    includeFontPadding: false,
  },
});
