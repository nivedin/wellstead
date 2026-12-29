import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { covers } from '@/components/tabs/seen';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { liftSplash, splashUp } from '@/lib/splash';

import { arrived, hurried, landed } from './arrival';
import { Flow } from './flow';

/** It comes over what they were signed out of, and goes from over Today. */
const COMES = 400;
const GOES = 450;
/** Today is drawn under it by the time frames have come on time for so long, in ms. It never waits longer than the last. */
const ON_TIME = 34;
const EVEN = 200;
const LONGEST = 2000;
/** Someone who's tapped something there already has it sooner. */
const HURRIES = { goes: 160, even: 60 };

type Props = {
  /** Its last page is Today's own first screen: the tabs can be put up under it. */
  onHome: () => void;
  /** It's gone from over them. */
  onGone: () => void;
};

/** Onboarding, over the whole app: that way its last page can become Today, which then takes over from it. */
export function Onboarding({ onHome, onGone }: Props) {
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [fromSplash] = useState(splashUp);
  const [stage, setStage] = useState<'comes' | 'is' | 'home' | 'goes'>(fromSplash ? 'is' : 'comes');
  const shown = useSharedValue(fromSplash ? 1 : 0);

  const onShown = () => {
    if (fromSplash) liftSplash({ same: true });
    else shown.set(withTiming(1, { duration: COMES, reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(setStage, 'is')));
  };

  const gone = () => {
    arrived();
    onGone();
  };
  /** How long frames have come on time, and then that it's on its way. */
  const even = useSharedValue(0);
  // Its fade would jump over whatever holds a frame up.
  const lift = useFrameCallback(({ timeSincePreviousFrame, timeSinceFirstFrame }) => {
    const before = even.get();
    if (before === Infinity) return;
    const gap = timeSincePreviousFrame ?? ON_TIME;
    const now = landed.get() && gap < ON_TIME ? before + gap : 0;
    const hurries = hurried.get();
    const goes = now > (hurries ? HURRIES.even : EVEN) || timeSinceFirstFrame > LONGEST;
    even.set(goes ? Infinity : now);
    if (!goes) return;
    scheduleOnRN(setStage, 'goes');
    shown.set(withTiming(0, { duration: hurries ? HURRIES.goes : GOES, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(gone)));
  }, false);
  useEffect(() => {
    if (stage !== 'home') return;
    lift.setActive(true);
    return () => lift.setActive(false);
  }, [stage, lift]);

  // While there's nothing under it it's all there: seen through ever so slightly, it would be drawn twice each frame.
  const alone = stage === 'is';
  const cover = useAnimatedStyle(() => (alone ? { opacity: 1 } : covers(shown.get())));
  return (
    <Animated.View
      accessibilityViewIsModal
      // As one: Android would fade each thing on it on its own. It only takes notice of this as the view is first drawn.
      needsOffscreenAlphaCompositing
      pointerEvents={stage === 'goes' ? 'none' : 'auto'}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
      }}
      style={[StyleSheet.absoluteFill, cover]}>
      {settings && signedIn !== undefined && size && (
        <Flow
          settings={settings}
          signedIn={signedIn}
          size={size}
          fromSplash={fromSplash}
          onShown={onShown}
          onHome={() => {
            setStage('home');
            onHome();
          }}
        />
      )}
    </Animated.View>
  );
}
