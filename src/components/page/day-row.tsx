import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { usePaper } from '@/components/one/paper';
import { HEADING_SCALE, words } from '@/components/tabs/parts';
import { useDb } from '@/db/use-db';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { ofClient } from '@/lib/of-client';
import { useSheetParams } from '@/lib/sheet-route';

/** A row's day has this much of its left. */
const DAY = 54;

type Props = {
  at: number;
  /** What's under the date: the month, or on a page of one, the day of the week. */
  under: 'month' | 'weekday';
  /** All of the row, read as one. */
  label: string;
  /** What was done, and a line about it. */
  title: ReactNode;
  detail: string;
  /** What there was to it at the far side. */
  children?: ReactNode;
  /** The workout it opens, and which of the two its name is in. */
  workout: { id: string; name: string; in: 'title' | 'detail' };
};

/** A workout by its day. It opens that. */
export function DayRow({ at, under, label, title, detail, children, workout }: Props) {
  const db = useDb();
  const paper = usePaper();
  const sheet = useSheetParams();
  const { as, open } = useRowTo(`${under} ${workout.id}`);
  const { fontScale } = useWindowDimensions();
  const date = new Date(at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => open({ pathname: '/history/[id]', params: { id: workout.id, ...sheet, ...ofClient(db) } }, workout.name)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={{ width: DAY * Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale)) }}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.day, { color: paper.ink }]}>
          {date.getDate()}
        </Text>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
          {date.toLocaleDateString(undefined, under === 'month' ? { month: 'short' } : { weekday: 'short' })}
        </Text>
      </View>
      <View style={styles.what}>
        <Glides as={workout.in === 'title' ? as : null}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.title, { color: paper.ink }]}>
            {title}
          </Text>
        </Glides>
        <Glides as={workout.in === 'detail' ? as : null}>
          <Text numberOfLines={fontScale > 1.25 ? 2 : 1} style={[words.small, { color: paper.dim }]}>
            {detail}
          </Text>
        </Glides>
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingVertical: 13 },
  pressed: { opacity: 0.55 },
  day: { fontSize: 28, lineHeight: 30, fontWeight: '700', letterSpacing: -0.84, fontVariant: ['tabular-nums'] },
  what: { flex: 1, marginRight: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
});
