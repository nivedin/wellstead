import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { usePage } from '@/components/page/page';
import { Fact, Quiet } from '@/components/page/parts';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { EDGE, HEADING_SCALE, Meter, Section, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

export type Day = { day: number; value: number };

type Props = {
  /** Oldest first; the last is today. */
  days: Day[];
  goal: number;
  format: (value: number) => string;
  unit?: string;
};

const said = (figure: string, unit?: string) => (unit ? `${figure} ${unit}` : figure);

/** The last seven days: their average, how many got to the goal, and a bar for each. */
export function LastWeek({ days, goal, format, unit }: Props) {
  const c = useColors();
  const paper = usePaper();
  const average = format(days.reduce((sum, { value }) => sum + value, 0) / days.length);
  const met = days.filter(({ value }) => value >= goal).length;
  const top = Math.max(goal, ...days.map(({ value }) => value));
  const told = [words.text, { color: paper.ink }];
  return (
    <Section wide title="Last 7 Days">
      <View style={styles.facts}>
        <View accessible accessibilityLabel={`Average, ${said(average, unit)}`}>
          <Fact>
            {average}
            {unit && <Quiet>{` ${unit}`}</Quiet>}
          </Fact>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={told}>
            Average
          </Text>
        </View>
        <View accessible accessibilityLabel={`At Goal, ${met} of ${days.length}`}>
          <Fact>
            {met} of {days.length}
          </Fact>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={told}>
            At Goal
          </Text>
        </View>
      </View>
      <View style={styles.bars}>
        {days.map(({ day, value }, i) => {
          const now = i === days.length - 1;
          const date = new Date(day);
          return (
            <View
              key={day}
              accessible
              accessibilityLabel={`${date.toLocaleDateString(undefined, { weekday: 'long' })}, ${said(format(value), unit)}${value >= goal ? ', Goal Met' : ''}`}
              style={styles.column}>
              <View style={styles.slot}>
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(LOW, Math.round((value / top) * BARS)) },
                    value >= goal
                      ? {
                          experimental_backgroundImage: `linear-gradient(${c.accentPale}, ${c.accent})`,
                          boxShadow: paper.dark ? `0 0 16px ${c.accent}66` : undefined,
                        }
                      : { backgroundColor: paper.off },
                  ]}
                />
              </View>
              <Text
                maxFontSizeMultiplier={MAX_TEXT_SCALE}
                style={[words.small, now ? [words.strong, { color: paper.ink }] : { color: paper.dim }]}>
                {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </Text>
            </View>
          );
        })}
      </View>
    </Section>
  );
}

/** The days before today, latest first, each against the goal and lit where it got there. */
export function LastDays({ days, goal, format, unit, onOpen }: Props & { onOpen?: (day: number) => void }) {
  const paper = usePaper();
  const { fontScale } = useWindowDimensions();
  const larger = Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale));
  return (
    <Section wide title="Last 30 Days">
      {days
        .slice(0, -1)
        .reverse()
        .map(({ day, value }) => {
          const date = new Date(day);
          const total = format(value);
          const met = value >= goal;
          const row = (
            <>
              <Text
                maxFontSizeMultiplier={MAX_TEXT_SCALE}
                numberOfLines={1}
                style={[words.text, { width: DATE * larger, color: paper.dim }]}>
                {`${date.toLocaleDateString(undefined, { weekday: 'short' })} ${date.getDate()}`}
              </Text>
              <Meter share={value / goal} quiet={!met} style={styles.along} />
              <Text
                maxFontSizeMultiplier={MAX_TEXT_SCALE}
                numberOfLines={1}
                style={[
                  styles.total,
                  { width: (unit ? TOTAL : COUNT) * larger, color: value > 0 ? paper.ink : paper.dim },
                ]}>
                {total}
                {unit && <Quiet small>{` ${unit}`}</Quiet>}
              </Text>
              {onOpen && (
                <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={paper.faint} />
              )}
            </>
          );
          const label = `${date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${said(total, unit)}${met ? ', Goal Met' : ''}`;
          return onOpen ? (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onOpen(day)}
              style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
              {row}
            </Pressable>
          ) : (
            <View key={day} accessible accessibilityLabel={label} style={styles.day}>
              {row}
            </View>
          );
        })}
    </Section>
  );
}

/** What was logged, one under another, as wide as the page for each to be swiped away. */
export const Log = ({ children }: { children: ReactNode }) => <View style={styles.log}>{children}</View>;

/** One of them: when, and how much. */
export function LogRow({ when, what, onDelete }: { when: string; what: string; onDelete: () => void }) {
  const paper = usePaper();
  return (
    <SwipeToDelete bare label={`${when}, ${what}`} onDelete={onDelete}>
      <View style={styles.logged}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
          {when}
        </Text>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.ink }]}>
          {what}
        </Text>
      </View>
    </SwipeToDelete>
  );
}

/** How many rows a long list starts with, how many come at a time, and how far ahead of its end. */
const FIRST = 14;
const MORE = 30;
const AHEAD = 900;

/** How many rows of a list as long as `all` are there: a few to start with, and more as its end is scrolled to. */
export function useGrowing(all: number) {
  const { height } = useWindowDimensions();
  const { scroll } = usePage();
  const [shown, setShown] = useState(FIRST);
  const end = useSharedValue(Infinity);
  const more = shown < all;
  useAnimatedReaction(
    () => more && scroll.get() + height + AHEAD > end.get(),
    (is, was) => {
      if (is && !was) scheduleOnRN(setShown, shown + MORE);
    },
  );
  return { shown, onContentSizeChange: (_: number, tall: number) => end.set(tall) };
}

const BARS = 128;
const LOW = 5;
/** How wide a day's date and its total are. */
const DATE = 58;
const TOTAL = 92;
const COUNT = 74;

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', gap: 44 },
  bars: { flexDirection: 'row', gap: 14, marginTop: 22 },
  column: { flex: 1, alignItems: 'center', gap: 8 },
  slot: { alignSelf: 'stretch', height: BARS, justifyContent: 'flex-end' },
  bar: { borderRadius: 5, borderCurve: 'continuous' },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  pressed: { opacity: 0.55 },
  along: { flex: 1 },
  total: {
    textAlign: 'right',
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  log: { marginHorizontal: -EDGE },
  logged: {
    minHeight: 56,
    paddingHorizontal: EDGE,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
});
