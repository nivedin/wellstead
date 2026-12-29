import { StyleSheet, Text, useWindowDimensions } from 'react-native';

import type { Carry } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { BAR } from '@/components/page/page';
import { EDGE } from '@/components/tabs/parts';
import { barLoad, streakHeadline, type Streak } from '@/lib/streak';
import { useWindowInsets } from '@/lib/window-insets';

import { BarPicture, drawBar, ROW_BAR, useBarLook } from './bar-picture';

/** The bar's picture starts so far up under the page's bar. */
export const UNDER = 14;
const NUMBER = { size: 128, line: 132 };

/**
 * The top of the streak's page: the bar, and the number under it. Both come from its row (`carry`), so where they'll be
 * is known there, and `read` begins to draw the bar as large as that has it.
 */
export function useStreakTop(streak: Streak) {
  const { ink } = usePaper();
  const { width } = useWindowDimensions();
  const { top } = useWindowInsets();
  const look = useBarLook();
  const what = barLoad(streak);
  const size = { width, height: Math.min(width * 0.95, 420) };
  const from = top + BAR - UNDER;
  const bar = <BarPicture what={what} {...size} first={ROW_BAR} />;
  const number = (
    <Text allowFontScaling={false} style={[styles.number, { color: ink }]}>
      {streakHeadline(streak).number}
    </Text>
  );
  const carry: Carry = {
    plates: { spot: { x: 0, y: from, ...size }, look: { of: 'view', node: bar } },
    weeks: {
      spot: { x: EDGE, y: from + size.height, width: width - 2 * EDGE, height: NUMBER.line },
      look: { of: 'text', node: number, ...NUMBER },
    },
  };
  return { bar, number, carry, read: () => drawBar(what, look, size) };
}

const styles = StyleSheet.create({
  number: { fontSize: NUMBER.size, lineHeight: NUMBER.line, fontWeight: '700', letterSpacing: -5, fontVariant: ['tabular-nums'] },
});
