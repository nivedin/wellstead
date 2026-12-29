import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { BrandMark } from '@/components/brand-mark';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { tellsOf, type Page } from '@/lib/onboarding/layout';

import { TEXT_SCALE } from '../leaf';

/** A message as the phone will show it: when it comes, and whether that can be changed; what it's called and what it says. */
export type Tell = { when: string; onWhen?: () => void; title: string; text: string; on: boolean; onChange: (on: boolean) => void };

const slides = cubicBezier(0.3, 0, 0.1, 1);
/** `tellsOf` has the words' room from these. */
const PAD = 16;
const MARK = 38;
const GAP = 12;
/** The line that says when, with what's under it, and how tall another line is for its size. */
const WHEN = { line: 17, under: 2 };
const LINE = 1.31;
/** A line still too long gets smaller before it's cut short. */
const fits = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.65, maxFontSizeMultiplier: TEXT_SCALE } as const;

/** The messages there can be, each on its own pane of glass, with a switch. The glass is drawn. */
export function Tells({ page, tells, accent }: { page: Page; tells: readonly Tell[]; accent: string }) {
  const paper = usePaper();
  const { side } = page;
  const { tall, tops, words } = tellsOf(page, tells.length);
  const line = Math.round(words * LINE);
  const sized = { fontSize: words, lineHeight: line };
  /** Where the first of its three lines is: they're in the middle. */
  const first = tall / 2 - (WHEN.line / 2 + WHEN.under / 2 + line) * page.text;
  return tells.map(({ when, onWhen, title, text, on, onChange }, i) => (
    <Animated.View
      key={title}
      style={[
        styles.tell,
        { top: tops[i], height: tall, left: side - 2, right: side - 2, opacity: on ? 1 : 0.45, transform: [{ scale: on ? 1 : 0.973 }] },
        { transitionProperty: ['opacity', 'transform'], transitionDuration: 300 },
      ]}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${when}: ${title}. ${text}`}
        onPress={() => {
          Haptics.selectionAsync();
          onChange(!on);
        }}
        style={({ pressed }) => [styles.pane, { opacity: pressed ? 0.7 : 1 }]}>
        <View style={styles.mark}>
          <BrandMark size={25} color="#FFFFFF" />
        </View>
        <View style={styles.says}>
          <Text numberOfLines={1} maxFontSizeMultiplier={TEXT_SCALE} style={[styles.when, { color: onWhen ? 'transparent' : 'rgba(255, 255, 255, 0.55)' }]}>
            {when}
          </Text>
          <Text {...fits} style={[styles.text, styles.title, sized, { color: paper.ink }]}>
            {title}
          </Text>
          <Text {...fits} style={[styles.text, sized, { color: 'rgba(255, 255, 255, 0.79)' }]}>
            {text}
          </Text>
        </View>
        <Switch on={on} accent={accent} />
      </Pressable>
      {onWhen && (
        // Over the line that says it, and larger, for a finger.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${when}`}
          onPress={onWhen}
          style={({ pressed }) => [styles.time, { opacity: pressed ? 0.55 : 1 }]}>
          <View style={[styles.timeLine, { top: first }]}>
            <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.when, { color: 'rgba(255, 255, 255, 0.85)' }]}>
              {when}
            </Text>
            <Icon ios="chevron.up.chevron.down" android="unfold_more" size={11} weight="semibold" color="rgba(255, 255, 255, 0.6)" />
          </View>
        </Pressable>
      )}
    </Animated.View>
  ));
}

function Switch({ on, accent }: { on: boolean; accent: string }) {
  return (
    <Animated.View
      style={[
        styles.switch,
        { backgroundColor: on ? accent : 'rgba(255, 255, 255, 0.17)', transitionProperty: 'backgroundColor', transitionDuration: 250 },
      ]}>
      <Animated.View
        style={[
          styles.knob,
          { transform: [{ translateX: on ? 20 : 0 }], transitionProperty: 'transform', transitionDuration: 250, transitionTimingFunction: slides },
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tell: { position: 'absolute' },
  pane: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: GAP, paddingHorizontal: PAD },
  mark: { width: MARK, height: MARK, borderRadius: 9.5, borderCurve: 'continuous', backgroundColor: '#0A0A0C', alignItems: 'center', justifyContent: 'center' },
  says: { flex: 1 },
  when: { fontSize: 13, lineHeight: WHEN.line, marginBottom: WHEN.under },
  text: { letterSpacing: -0.19 },
  title: { fontWeight: '600' },
  time: { position: 'absolute', left: PAD + MARK + 2, top: 0, height: 44, minWidth: 110 },
  timeLine: { position: 'absolute', left: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  switch: { width: 51, height: 31, borderRadius: 15.5, padding: 2 },
  knob: { width: 27, height: 27, borderRadius: 13.5, backgroundColor: '#FFFFFF' },
});
