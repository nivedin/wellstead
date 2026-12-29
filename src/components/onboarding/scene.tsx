import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { fadeTo } from '@/components/one/scene';
import { seen } from '@/components/tabs/seen';

const ease = Easing.bezier(0.23, 1, 0.32, 1);
const IN = { wait: 60, ms: 420 };
const OUT = { wait: 0, ms: 200 };
/** Going on, a scene comes up from behind and the one before goes by; going back, the other way round. */
const BEHIND = 0.965;
const PAST = 1.03;

const day = { dark: '#1D1618', light: '#FFFFFF' };

/** The light that falls on the page behind a picture, `cold` for the night. */
export function Pools({ cold, dark }: { cold: boolean; dark: boolean }) {
  const pool = (at: string, color: string, shown: boolean) => (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { experimental_backgroundImage: `radial-gradient(${at}, ${color}, ${color}00)`, opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 400 },
      ]}
    />
  );
  return (
    <>
      {pool('76% 42% at 52% 39%', dark ? day.dark : day.light, !cold)}
      {pool('80% 44% at 50% 40%', dark ? '#14161B' : day.light, cold)}
    </>
  );
}

type Props = {
  /** Left out once it's on its way out. */
  shown: boolean;
  forward: boolean;
  /** Has its pictures here: it comes in whole. */
  load: () => Promise<unknown>;
  onGone: () => void;
  /** What it grows from, in shares of the page. */
  about?: string;
  children: ReactNode;
};

/** One question's picture, coming out of the dark and going back into it. */
export function Scene({ shown, forward, load, onGone, about = '50% 42%', children }: Props) {
  const still = useReducedMotion();
  const light = useSharedValue(0);
  const size = useSharedValue(still ? 1 : forward ? BEHIND : PAST);
  const [ready, setReady] = useState(false);

  const fetch = useEffectEvent(load);
  useEffect(() => {
    let wanted = true;
    // Without its pictures there's still what's written.
    const here = () => wanted && setReady(true);
    fetch().then(here, here);
    return () => {
      wanted = false;
    };
  }, []);

  useEffect(() => {
    if (!shown) {
      light.set(fadeTo(0, OUT, Easing.out(Easing.quad)));
      if (!still) size.set(withTiming(forward ? PAST : BEHIND, { duration: 500, easing: ease }));
    } else if (ready) {
      light.set(fadeTo(1, IN, Easing.out(Easing.quad)));
      size.set(withTiming(1, { duration: 600, easing: ease }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- which way it goes is settled as it goes
  }, [shown, ready, still, light, size]);

  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => gone(), OUT.ms + 40);
    return () => clearTimeout(timer);
  }, [shown]);

  const style = useAnimatedStyle(() => ({ ...seen(light.get()), transform: [{ scale: size.get() }] }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: about }, style]}>
      {children}
    </Animated.View>
  );
}
