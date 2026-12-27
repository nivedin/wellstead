import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { TEXT_SCALE } from '@/components/onboarding/controls';
import { Pools, Scene } from '@/components/onboarding/scene';
import { nudge, Turn, type Steps, type Turned } from '@/components/onboarding/turn';
import { StepButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { usePage } from '@/components/page/page';
import type { Choice } from '@/components/table/popover';
import { EDGE, words } from '@/components/tabs/parts';
import { useWindowInsets } from '@/lib/window-insets';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { fitStep, OVER, pageOf } from '@/lib/onboarding/fit';
import { perPoint, type Dial } from '@/lib/onboarding/plinth';
import type { Fit } from '@/lib/one/scenes';

/** How far under the status bar what the number's of is said. */
const SAID = 50;
/** What's under the picture starts so far under the main button's top, out of sight till it's scrolled to. */
const NEXT = 12;

/** What the page is of, put together for the screen: how large its stage is, and how high. */
export function useStageFit(): { fit: Fit; go: number; under: number } {
  const { width } = useWindowDimensions();
  const { bottom } = useWindowInsets();
  const { top, tall } = usePage();
  const page = pageOf(width, tall, { top, bottom });
  return { fit: fitStep('protein', page, page.go), go: page.go, under: page.under };
}

type DialProps = {
  turned: Turned;
  dial: Dial;
  steps: Steps;
  /** What it sets and what it's at, said aloud. */
  label: string;
  value: string;
  /** What − and + do, where that isn't a step of the dial. */
  onStep?: (way: 1 | -1) => void;
  /** It's been turned, or stepped. */
  onTouch?: () => void;
};

type Props = {
  /** What the number's of, or what was just done: another `of` comes in over the one before. */
  of: string;
  info: ReactNode;
  /** Where on the stage what's under it starts; with none it's as high as the page, down to the main button. */
  foot?: number;
  /** What's turned to choose what's logged. */
  dial?: DialProps;
  /** What it shows is known. */
  ready?: boolean;
  /** Has its pictures here before it's seen. */
  load: () => Promise<unknown>;
  children: (fit: Fit) => ReactNode;
};

/** The day on a stage: a number, what it's of over it, and in front of it the thing itself, on a plinth that's turned. */
export function DayStage({ of, info, foot, dial, ready = true, load, children }: Props) {
  const { dark } = usePaper();
  const still = useReducedMotion();
  const { top } = usePage();
  const { fit, go, under } = useStageFit();
  const high = foot === undefined ? go + NEXT : fit.y + foot * fit.k;
  const step = (way: 1 | -1) => {
    if (!dial) return;
    dial.onTouch?.();
    if (dial.onStep) dial.onStep(way);
    else nudge(dial.turned, way, dial.steps);
  };
  return (
    <View style={{ height: high }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: go }}>
        <Pools cold={false} dark={dark} />
        {ready && (
          <Scene shown forward about="50% 60%" load={load} onGone={() => {}}>
            {children(fit)}
          </Scene>
        )}
      </View>
      {dial && (
        <Turn
          turned={dial.turned}
          steps={dial.steps}
          per={perPoint(dial.dial)}
          scale={fit.k}
          scrolls
          label={dial.label}
          value={dial.value}
          onAdjust={step}
          onTurn={() => dial.onTouch?.()}
          onRest={() => {}}
          top={under}
          bottom={high - go + 12}
        />
      )}
      <Animated.View
        key={of}
        entering={fadeIn(200)}
        exiting={fadeOut(120)}
        pointerEvents="box-none"
        accessibilityLiveRegion="polite"
        style={[styles.info, { top: top + SAID }]}>
        {info}
      </Animated.View>
      {dial && (
        <Animated.View
          entering={riseIn(8, still).duration(340)}
          pointerEvents="box-none"
          style={[styles.sides, { top: go - OVER.steps }]}>
          <StepButton icon={{ ios: 'minus', android: 'remove' }} label="Less" onStep={() => step(-1)} />
          <StepButton icon={{ ios: 'plus', android: 'add' }} label="More" onStep={() => step(1)} />
        </Animated.View>
      )}
    </View>
  );
}

type ChangesProps = {
  title: string;
  /** All it says, aloud: the number behind it can't be read by itself. */
  label: string;
  choices: Choice[];
  /** The day has got there. */
  done?: boolean;
};

/** What the number's of, which a tap changes: "of 2,500 ml". */
export function Changes({ title, label, choices, done = false }: ChangesProps) {
  const paper = usePaper();
  const { openMenu } = usePage();
  const own = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      ref={own}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}
      onPress={() => openMenu(choices, own, 'middle')}
      style={({ pressed }) => [styles.changes, pressed && styles.pressed]}>
      {done && <Icon ios="checkmark" android="check" size={17} weight="bold" color={paper.ink} />}
      <Text
        maxFontSizeMultiplier={TEXT_SCALE}
        style={[words.text, done ? [words.strong, { color: paper.ink }] : { color: paper.dim }]}>
        {title}
      </Text>
      <Icon ios="chevron.down" android="keyboard_arrow_down" size={14} weight="semibold" color={paper.dim} />
    </Pressable>
  );
}

/** What was just logged, with a way to take it back. */
export function Logged({ what, onUndo }: { what: string; onUndo: () => void }) {
  const paper = usePaper();
  return (
    <>
      <Text maxFontSizeMultiplier={TEXT_SCALE} style={[words.text, { color: paper.dim }]}>
        Logged {what}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={12}
        onPress={onUndo}
        style={({ pressed }) => pressed && styles.pressed}>
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
          Undo
        </Text>
      </Pressable>
    </>
  );
}

/** What was just logged can be taken back for this long. */
const UNDO = 4200;

/** Takes `note` away again a while after it's put there. */
export function useGoes(note: unknown, clear: () => void) {
  const latest = useRef(clear);
  useEffect(() => {
    latest.current = clear;
  });
  useEffect(() => {
    if (!note) return;
    const gone = setTimeout(() => latest.current(), UNDO);
    return () => clearTimeout(gone);
  }, [note]);
}

const styles = StyleSheet.create({
  info: {
    position: 'absolute',
    left: EDGE,
    right: EDGE,
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  changes: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pressed: { opacity: 0.55 },
  sides: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', justifyContent: 'space-between' },
});
