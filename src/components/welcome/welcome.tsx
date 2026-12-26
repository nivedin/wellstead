import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { GoButton } from '@/components/one/controls';
import { Night } from '@/components/one/paper';
import { fadeTo } from '@/components/one/scene';
import { seen } from '@/components/tabs/today-stage';
import { liftSplash, splash, splashUp } from '@/lib/splash';
import { fitWelcome, words } from '@/lib/welcome/fit';
import { LIGHT, OPENED, PULL_AT, said } from '@/lib/welcome/opening';
import { PULL, PULL_MS, REST_MS } from '@/lib/welcome/pull';

import { useWelcomePictures } from './pictures';
import { WelcomeScene } from './scene';

/** How far the words follow the phone's text size, and the last line, which is one line long. */
const TEXT_SCALE = 1.5;
const ACCOUNT_SCALE = 1.25;
/** How long the weight takes to settle at the top, and what works to stop flaring. */
const SETTLES = 1500;
/** A breath, in and out. */
const BREATH = 4300;
/** The splash screen goes after this long, whatever it's waiting for. */
const LONGEST = 1500;

/** A run of `ms` at an even pace, for what goes by the time. Reduce Motion is seen to by what's drawn from it. */
const run = (to: number, ms: number, done?: () => void) => {
  'worklet';
  return withTiming(to, { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
    'worklet';
    if (finished && done) done();
  });
};

/** Does this so many frames from now. Returns what stops it. */
function inFrames(count: number, task: () => void): () => void {
  let left = count;
  const next = () => {
    left -= 1;
    if (left > 0) frame = requestAnimationFrame(next);
    else task();
  };
  let frame = requestAnimationFrame(next);
  return () => cancelAnimationFrame(frame);
}

type Props = {
  /** It's what's being looked at, not on its way out. */
  shown: boolean;
  onStart: () => void;
  onSignIn: () => void;
  /** It has gone from sight. */
  onGone: () => void;
};

/**
 * The first screen of all: it opens out of the splash screen, whose W becomes the lamp of a dark room where someone
 * lifts a bar. Come back to, it's all there. A touch on the picture and they do another.
 */
export function Welcome({ shown, onStart, onSignIn, onGone }: Props) {
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [opens] = useState(splashUp);
  const [page, setPage] = useState<{ width: number; height: number } | null>(null);
  const { pictures, failed } = useWelcomePictures();
  const whole = pictures !== null && pictures.pull.length > 1;

  const clock = useSharedValue(opens ? 0 : OPENED);
  const lift = useSharedValue(opens && !still ? 0 : PULL);
  const since = useSharedValue(SETTLES);
  const breath = useSharedValue(0);
  const drift = useSharedValue(0);
  const [moves] = useState(() => ({ clock, lift, since, breath, drift }));
  /** How much of the page is there: come back to, it fades in once its pictures are here. */
  const there = useSharedValue(opens ? 1 : 0);

  // Under the scene there's the splash screen's own picture, till the light comes on. Once that has reached the screen
  // the splash can go: how soon the scene's first frame does depends on the phone, and there'd be nothing for a moment.
  const laidOut = page !== null;
  const under = useAnimatedStyle(() => ({ opacity: clock.get() < LIGHT ? 1 : 0 }));
  const [met, setMet] = useState(false);
  const meet = () => setMet(true);
  useEffect(() => (laidOut && met ? inFrames(2, () => liftSplash({ same: true })) : undefined), [laidOut, met]);
  useEffect(() => {
    const late = setTimeout(() => liftSplash({ same: true }), LONGEST);
    return () => clearTimeout(late);
  }, []);

  // Nothing waits on a frame once it moves: it starts with every picture unpacked, or without them if they can't be,
  // and once the scene has drawn them all ahead.
  const ready = laidOut && (whole || failed || (still && pictures !== null));
  const began = useRef(!opens);
  useEffect(() => {
    if (!ready || began.current) return;
    return inFrames(3, () => {
      began.current = true;
      clock.set(run(OPENED, OPENED));
      if (still) return;
      const settle = () => {
        'worklet';
        since.set(0);
        since.set(run(SETTLES, SETTLES));
      };
      lift.set(withDelay(PULL_AT, run(PULL, PULL_MS, settle), ReduceMotion.Never));
    });
  }, [ready, still, clock, lift, since]);

  useEffect(() => {
    if (still) return;
    breath.set(withDelay(OPENED + SETTLES, withRepeat(withTiming(1, { duration: BREATH / 2, easing: Easing.inOut(Easing.sin) }), -1, true)));
    drift.set(run(3600, 3_600_000));
  }, [still, breath, drift]);

  const here = shown && (opens || pictures !== null || failed);
  useEffect(() => {
    if (here) {
      there.set(fadeTo(1, { wait: 0, ms: 340 }));
      return;
    }
    if (shown) return;
    there.set(fadeTo(0, { wait: 0, ms: 340 }));
    const gone = setTimeout(onGone, 420);
    return () => clearTimeout(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each way
  }, [here, shown]);

  // Down and up again, at the pace it came up. Felt only when it's asked for: as the plates land, and at the top.
  const lifting = useRef(false);
  const again = () => {
    if (!whole || still || lifting.current || clock.get() < OPENED || since.get() < SETTLES * 0.4) return;
    lifting.current = true;
    const landed = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const up = () => {
      lifting.current = false;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
    };
    const land = () => {
      'worklet';
      scheduleOnRN(landed);
    };
    const top = () => {
      'worklet';
      since.set(0);
      since.set(run(SETTLES, SETTLES));
      scheduleOnRN(up);
    };
    lift.set(withSequence(ReduceMotion.Never, run(0, PULL_MS, land), withDelay(REST_MS, run(PULL, PULL_MS, top), ReduceMotion.Never)));
  };

  const view = useAnimatedStyle(() => seen(there.get()));
  const text = Math.min(TEXT_SCALE, Math.max(1, fontScale));
  const fit = page && fitWelcome(page.width, page.height, insets, text);

  return (
    <Night value>
      <Animated.View
        pointerEvents={shown ? 'auto' : 'none'}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setPage((was) => (was?.width === width && was.height === height ? was : { width, height }));
        }}
        style={[StyleSheet.absoluteFill, styles.page, view]}>
        {opens && (
          <Animated.View style={[StyleSheet.absoluteFill, styles.splash, under]}>
            <Image source={require('@/assets/images/splash-icon.png')} contentFit="contain" onDisplay={meet} onError={meet} style={styles.mark} />
          </Animated.View>
        )}
        {page && fit && (
          <>
            <WelcomeScene pictures={pictures} fit={fit} width={page.width} height={page.height} moves={moves} still={still} />
            <Pressable accessible={false} importantForAccessibility="no" onPress={again} style={[StyleSheet.absoluteFill, { bottom: page.height - fit.name }]} />
            <View pointerEvents="box-none" style={[styles.words, { top: fit.name }]}>
              <Word place={0} clock={clock} still={still}>
                <Text accessibilityRole="header" maxFontSizeMultiplier={TEXT_SCALE} style={styles.name}>
                  Wellstead
                </Text>
              </Word>
              <Word place={1} clock={clock} still={still} style={styles.what}>
                <Text maxFontSizeMultiplier={TEXT_SCALE} style={styles.line}>
                  The workout tracker that{'\n'}tells you what to lift next
                </Text>
              </Word>
            </View>
            <View pointerEvents="box-none" style={[styles.foot, { bottom: fit.foot }]}>
              <Word place={2} clock={clock} still={still}>
                <GoButton kind="start" title="Get Started" onPress={onStart} />
              </Word>
              <Word place={3} clock={clock} still={still}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Already have an account? Sign In"
                  onPress={onSignIn}
                  style={({ pressed }) => [styles.account, pressed && styles.pressed]}>
                  <Text maxFontSizeMultiplier={ACCOUNT_SCALE} style={styles.have}>
                    Already have an account? <Text style={styles.sign}>Sign In</Text>
                  </Text>
                </Pressable>
              </Word>
            </View>
          </>
        )}
      </Animated.View>
    </Night>
  );
}

/** One of the page's words, which come up into place one after another once the lamp is on. */
function Word({ place, clock, still, style, children }: { place: number; clock: SharedValue<number>; still: boolean; style?: object; children: ReactNode }) {
  const comes = useAnimatedStyle(() => {
    const k = said(clock.get(), place);
    return { opacity: k, transform: [{ translateY: still ? 0 : 16 * (1 - k) }] };
  });
  return <Animated.View style={[style, comes]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#000000' },
  splash: { alignItems: 'center', justifyContent: 'center', backgroundColor: splash.color },
  mark: { width: splash.mark, height: splash.mark },
  words: { position: 'absolute', left: 16, right: 16 },
  name: { fontSize: 46, lineHeight: words.name, fontWeight: '700', letterSpacing: -1.56, textAlign: 'center', color: '#FFFFFF' },
  what: { marginTop: words.gap },
  line: { fontSize: 20, lineHeight: words.line, letterSpacing: -0.36, textAlign: 'center', color: 'rgba(255, 255, 255, 0.8)' },
  foot: { position: 'absolute', left: 20, right: 20, gap: words.between },
  account: { height: words.account, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  have: { fontSize: 17, letterSpacing: -0.2, color: 'rgba(255, 255, 255, 0.7)' },
  sign: { fontWeight: '600', color: '#FFFFFF' },
});
