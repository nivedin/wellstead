import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { answersOf, type Page } from '@/lib/onboarding/layout';

import { TEXT_SCALE } from '../leaf';

const eases = cubicBezier(0.2, 0, 0, 1);

export type Answer<T> = { value: T; title: string };

type Props<T> = {
  page: Page;
  label: string;
  options: readonly Answer<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** Under the answers: workouts another app has. */
  imports?: { title: string; found: boolean; onPress: () => void };
};

/** The answers there are, as large type: the one chosen keeps its light, and the others give theirs up. */
export function Answers<T extends string>({ page, label, options, value, onChange, imports }: Props<T>) {
  const paper = usePaper();
  const at = answersOf(page, options.length, !!imports);
  const { side } = page;
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.answers, { top: at.top, left: side, right: side }]}>
        {options.map(({ value: own, title }) => {
          const chosen = own === value;
          return (
            <Pressable
              key={own}
              accessibilityRole="radio"
              accessibilityLabel={title}
              accessibilityState={{ checked: chosen }}
              onPress={() => {
                if (chosen) return;
                Haptics.selectionAsync();
                onChange(own);
              }}
              style={({ pressed }) => [styles.answer, { height: at.row }, pressed && styles.pressed]}>
              <Animated.Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={TEXT_SCALE}
                style={[
                  styles.title,
                  { color: chosen ? paper.ink : value === null ? 'rgba(255, 255, 255, 0.77)' : paper.faint },
                  { transitionProperty: 'color', transitionDuration: 200 },
                ]}>
                {title}
              </Animated.Text>
              <Animated.View
                style={{
                  opacity: chosen ? 1 : 0,
                  transform: [{ scale: chosen ? 1 : 0.7 }],
                  transitionProperty: ['opacity', 'transform'],
                  transitionDuration: 200,
                  transitionTimingFunction: eases,
                }}>
                <Icon ios="checkmark" android="check" size={24} weight="semibold" color={paper.ink} />
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      {imports && (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
          onPress={imports.onPress}
          style={({ pressed }) => [styles.imports, { top: at.imports, left: side, maxWidth: page.wide }, pressed && styles.pressed]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={TEXT_SCALE} style={[styles.words, { color: imports.found ? paper.ink : 'rgba(255, 255, 255, 0.7)' }]}>
            {imports.title}
          </Text>
          {imports.found ? (
            <Icon ios="checkmark" android="check" size={15} weight="semibold" color={paper.ink} />
          ) : (
            <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color="rgba(255, 255, 255, 0.7)" />
          )}
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  answers: { position: 'absolute' },
  answer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.52 },
  imports: { position: 'absolute', height: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  words: { flexShrink: 1, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
});
