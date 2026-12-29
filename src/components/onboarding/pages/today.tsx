import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type AnimatedRef } from 'react-native-reanimated';

import { WeekDays, type Week } from '@/components/bar/week-days';
import { usePaper } from '@/components/one/paper';
import { EDGE } from '@/components/tabs/parts';
import { TodayHero } from '@/components/tabs/today-hero';
import { startOfDay } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { comes } from '@/lib/onboarding/run';
import type { TodayFit } from '@/lib/tabs/fit';
import { useNow } from '@/lib/use-now';
import { useToday, type Hero } from '@/lib/use-today';

import { shows } from '../leaf';
import type { Words } from '../use-run';
import { LANDS } from './name';

/** Today's first screen, and the week that's under it. */
export type First = { hero: Hero; week: Week };

/** What Today has for them, once their answers are kept: the same its own tab works out. */
export function Works({ onFirst }: { onFirst: (first: First) => void }) {
  const now = useNow(true, 60_000);
  const { hero, week } = useToday(now, startOfDay(now), false);
  const tell = useEffectEvent(() => hero && week && onFirst({ hero, week }));
  const known = hero && week && JSON.stringify([hero, week.workouts, [...week.planned]]);
  useEffect(() => {
    tell();
  }, [known]);
  return null;
}

/** By night the week comes over the pieces that have become it, from this far through the change on. By day they go as they get there. */
const BECOMES = 0.82;

type Props = {
  greeting: { hello: string; name: string };
  first: First | undefined;
  fit: TodayFit;
  top: number;
  words: Words;
  /** They're on it, or on their way: till then it's put together unseen. And what's on it can be touched. */
  on: boolean;
  here: boolean;
  /** The name's on its way there, and the greeting waits with it. */
  glides: boolean;
  who: AnimatedRef<Animated.View>;
  onButton: () => void;
  onSwap: () => void;
};

/** Today's own first screen, over the pieces it comes from. The tab takes over from it as it stands. */
export function Today({ greeting, first, fit, top, words: { from, to, p }, on, here, glides, who, onButton, onSwap }: Props) {
  const { dark } = usePaper();
  const [today] = useState(() => startOfDay(Date.now()));
  const scrolled = useSharedValue(0);
  const there = useAnimatedStyle(() => shows(to.get() === 'today' ? comes(p.get()) : 0));
  const named = useAnimatedStyle(() => ({ opacity: glides && from.get() === 'name' && to.get() === 'today' && p.get() < LANDS ? 0 : 1 }));
  const week = useAnimatedStyle(() => ({ opacity: dark ? Math.min(1, Math.max(0, (p.get() - BECOMES) / (1 - BECOMES))) : 1 }));
  return (
    <Animated.View
      pointerEvents={here ? 'box-none' : 'none'}
      accessibilityElementsHidden={!here}
      importantForAccessibility={here ? 'auto' : 'no-hide-descendants'}
      needsOffscreenAlphaCompositing
      style={[StyleSheet.absoluteFill, there]}>
      <TodayHero
        greeting={greeting}
        today={today}
        hero={first?.hero}
        fit={fit}
        top={top}
        scrolled={scrolled}
        inView={on}
        there={false}
        who={{ ref: who, style: named }}
        onButton={onButton}
        onSwap={onSwap}
      />
      <Animated.View needsOffscreenAlphaCompositing style={[styles.week, { top: fit.height }, week]}>
        {first && (
          <Animated.View entering={fadeIn(320)}>
            <WeekDays today={today} week={first.week} />
          </Animated.View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

/** Where the tab has it. */
const styles = StyleSheet.create({
  week: { position: 'absolute', left: 0, right: 0, marginTop: 14, paddingHorizontal: EDGE - 3 },
});
