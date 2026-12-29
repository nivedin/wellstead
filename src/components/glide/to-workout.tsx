import { useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions, type ColorValue } from 'react-native';

import { NAMES } from '@/components/clients/carry';
import { GO } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { loadPictures, masks, sideOf } from '@/components/one/pictures';
import { EDGE } from '@/components/tabs/parts';
import { clientOf } from '@/db/owner';
import { useDb } from '@/db/use-db';
import { useSettings } from '@/db/use-query';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { BESIDE, CLEAR, frameOf } from '@/lib/table/place';
import { formatDuration } from '@/lib/units';
import { useWindowInsets } from '@/lib/window-insets';

import type { Carry, Piece } from './glide';

/** The bar at the top of a page, where a name beside the way back starts in it, and how large that is; and what's between a workout's buttons. */
export const BAR = 48;
export const NAME = 52;
const TITLE = { size: 20, line: 26 };
export const GAP = 12;

/** A name at the top of a page, beside the way back: a workout's on its own, yours on Profile. */
export const titled = (name: string, color: ColorValue) => (
  <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, { color }]}>
    {name}
  </Text>
);

/** The same as it stands there, in a bar that starts so far down. */
export function useTitle(): (name: string, top: number) => Piece {
  const { ink } = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const text = Math.min(MAX_TEXT_SCALE, fontScale);
  const [size, line] = [TITLE.size * text, TITLE.line * text];
  return (name, top) => ({
    spot: { x: NAME, y: top + (BAR - line) / 2, width: width - NAME - EDGE, height: line },
    look: { of: 'text', node: titled(name, ink), size, line },
  });
}

/** The small body on a workout's page is read once the page it's opened from is still, to be there as soon as that is. */
const QUIET = 1500;
function readBody(dark: boolean) {
  for (const way of ['front', 'back']) {
    loadPictures(sideOf(dark), [0, 1].map((i) => `${way}-${i}`)).catch(() => {});
    loadPictures(masks, [0, 1, 2, 3].map((i) => `${way}-${i}`)).catch(() => {});
  }
}

const nothing = () => {};
const ADDS = { kind: 'Add Exercises', title: 'Add Exercises', onPress: nothing };

/** What the button on a client's page says: which workout of theirs it starts. */
export const startButton = (name: string) => ({ kind: `Start ${name}`, title: `Start ${name}` });

/** How long it's been, as its page has it. */
const CLOCK = { size: 20, line: 24, most: 1.15 };

/**
 * What of the page a workout's opened from goes on to its own, and where that will have it. Those set off at once,
 * before that page is there; the rest once it is.
 */
export function useToWorkout() {
  const { ink, dark } = usePaper();
  useEffect(() => {
    const timer = setTimeout(() => readBody(dark), QUIET);
    return () => clearTimeout(timer);
  }, [dark]);
  const insets = useWindowInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const table = useSettings()?.workout_view !== 'one';
  // A client's is under the row of everyone who's training.
  const client = clientOf(useDb()) !== null;
  const down = client ? insets.top + NAMES.height : 0;
  const top = !client ? insets.top : process.env.EXPO_OS === 'ios' ? CLEAR : 0;
  const frame = frameOf({ width, height: height - down, top, bottom: insets.bottom });
  const button = (x: number, wide: number) => ({ spot: { x, y: down + frame.go, width: wide, height: GO } });
  const title = useTitle();
  const clock = (since: number): Piece => {
    const text = Math.min(CLOCK.most, fontScale);
    const [size, line] = [CLOCK.size * text, CLOCK.line * text];
    const node = (
      <Text numberOfLines={1} maxFontSizeMultiplier={CLOCK.most} style={[styles.clock, { color: ink }]}>
        {formatDuration((Date.now() - since) / 1000)}
      </Text>
    );
    return { spot: { x: EDGE, y: down + frame.strip, width: 100, height: line }, look: { of: 'text', node, size, line } };
  };
  const wide = width - 2 * EDGE;
  const running = table ? button(EDGE + BESIDE, wide - 2 * BESIDE) : button(EDGE, wide);

  return {
    /**
     * To the count before its first set, or right to that where it's a client's: started from a sheet, the button says
     * on its way which it is, as it may be another than its page has on it.
     */
    starts: (name: string): Carry => ({
      name: title(name, down + frame.head),
      go: client ? { ...running, look: { of: 'button', props: { ...startButton(name), onPress: nothing } } } : button(EDGE, wide - GO - GAP),
      round: button(width - EDGE - GO, GO),
      body: true,
      lift: true,
      value: true,
      size: true,
    }),
    /** The same from a page that hasn't its name. */
    unnamed: (): Carry => ({ go: button(EDGE, wide - GO - GAP), round: button(width - EDGE - GO, GO) }),
    /** To its page, where it has nothing in it yet: the button says so on its way. */
    empties: (): Carry => ({ go: { ...button(EDGE, wide), look: { of: 'button', props: ADDS } } }),
    /** Back to the one that's running: only what's known to be where, as the rest would come late and over what's there. */
    resumes: ({ name, startedAt }: { name: string; startedAt: number }): Carry => ({
      ...(table && { name: title(name, down + frame.head), clock: clock(startedAt) }),
      go: running,
      body: true,
    }),
    /** The same from the bar over another page, which has its name. */
    fromBar: (name: string): Carry => (table ? { name: { ...title(name, down + frame.head), from: 'bar name' } } : {}),
  };
}

const styles = StyleSheet.create({
  title: { fontSize: TITLE.size, lineHeight: TITLE.line, fontWeight: '700', letterSpacing: -0.44 },
  clock: { fontSize: CLOCK.size, lineHeight: CLOCK.line, fontWeight: '700', letterSpacing: -0.56, fontVariant: ['tabular-nums'] },
});
