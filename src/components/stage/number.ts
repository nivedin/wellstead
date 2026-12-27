import { useEffect } from 'react';
import {
  Easing,
  useAnimatedReaction,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import type { Moving, Said } from '@/components/one/number';
import { type } from '@/components/one/pictures';
import { place, seatsOf } from '@/lib/one/figures';

/** As large as a number's drawn. */
const MOST = 200;

type Props = {
  text: DerivedValue<string>;
  to: DerivedValue<string>;
  by: SharedValue<number>;
  most: DerivedValue<number>;
  /** What the unit takes up; null where nothing's said beside it. */
  aside: number | null;
  known: boolean;
  typing: boolean;
  still: boolean;
};

/** A number wide enough for the stage's sides, with its word where that's more than a letter. */
const ROOM = 330;

/** How large a number is on the stage, for one that's counting to it to be as large from the start. */
export const sizeOf = (figures: string) => place(figures, false, MOST, type.widths, ROOM).size;

/** The number's own movement: its digits roll when it's stepped, and change where they are while it's turned or counts. */
export function useStageNumber({ text, to, by, most, aside: unit, known, typing, still }: Props): Moving {
  const alone = unit === null;
  const aside = unit ?? 0;
  const said = useSharedValue<Said>({ was: '', is: '', by: 0 });
  const roll = useSharedValue(1);
  const [size, x, col] = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const sure = useSharedValue(known ? 1 : 0.4);
  const caret = useSharedValue(0);
  const open = useSharedValue(typing ? 1 : 0);

  useAnimatedReaction(
    () => ({ is: text.get(), to: to.get(), most: most.get() }),
    (now) => {
      // What it says and where that goes are set together: a frame apart, its unit would be over its last figure.
      const seats = seatsOf(now.is, now.to);
      // One with a half is drawn a little under its most, which here is all of it.
      const at = place(seats, false, now.most + (seats.indexOf('.') < 0 ? 0 : 6), type.widths, ROOM - aside, alone);
      size.set(at.size);
      x.set(at.x - aside / 2);
      col.set(at.col - aside / 2);
      const { is: was, seats: had } = said.get();
      if (now.is === was && seats === had) return;
      const rolls = now.is === was ? 0 : by.get();
      said.set({ was, is: now.is, by: still ? 0 : rolls, seats });
      if (rolls === 0) {
        roll.set(1);
        return;
      }
      by.set(0);
      roll.set(0);
      roll.set(withTiming(1, { duration: 200, easing: Easing.linear }));
    },
  );
  useEffect(() => {
    sure.set(withTiming(known ? 1 : 0.4, { duration: 200 }));
  }, [known, sure]);
  useEffect(() => {
    open.set(withTiming(typing ? 1 : 0, { duration: still ? 0 : 160 }));
    if (!typing || still) {
      caret.set(typing ? 1 : 0);
      return;
    }
    const lit = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    caret.set(withRepeat(withSequence(lit(1, 0), lit(0, 583), lit(0, 477)), -1));
  }, [typing, still, open, caret]);

  return { said, roll, size, x, col, sure, caret, open };
}
