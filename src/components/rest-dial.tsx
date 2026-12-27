import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Picks } from '@/components/page/parts';
import { Ruler, sendRule, useRule } from '@/components/ruler';
import { Sheet, SHEET_SCALE, SheetButton } from '@/components/sheet';
import { words } from '@/components/tabs/parts';
import { REST_MOST, REST_STEP } from '@/lib/rest-times';
import { formatDuration } from '@/lib/units';

/** The rests most often wanted, a tap away. */
const REST_PRESETS = [0, 60, 90, 120, 180];
/** A longer mark each half a minute. */
const LONG = 30 / REST_STEP;

type DialProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** What it opens on, and what it can be set to. */
  value: number;
  from: number;
  to: number;
  step: number;
  /** A longer mark every so many steps, and what a screen reader's one step is worth. */
  long: number;
  nudge: number;
  /** As it's written. */
  say: (value: number) => string;
  /** The ones most often wanted, a tap away. */
  presets: number[];
  /** The button's title, for what choosing does here: "Start" or "Done". */
  action: string;
  onDone: (value: number) => void;
  /** A second choice under the button, for a rest time that can follow another: "Use Default (1:30)". */
  other?: { title: string; onPress: () => void };
};

/** One number to set: itself, large, a ruler to slide it by, and the usual ones a tap away. */
export function DialSheet({ visible, onClose, title, onDone, other, ...dial }: DialProps) {
  const paper = usePaper();
  const heading = (
    <Text
      accessibilityRole="header"
      maxFontSizeMultiplier={SHEET_SCALE}
      style={[words.text, styles.title, { color: paper.dim }]}>
      {title}
    </Text>
  );
  return (
    <Sheet visible={visible} onClose={onClose} heading={heading}>
      <Dial
        {...dial}
        title={title}
        onDone={(value) => {
          onClose();
          onDone(value);
        }}
        other={
          other && {
            title: other.title,
            onPress: () => {
              onClose();
              other.onPress();
            },
          }
        }
      />
    </Sheet>
  );
}

type RestProps = Pick<DialProps, 'visible' | 'onClose' | 'action' | 'onDone' | 'other'> & {
  title?: string;
  /** The time it opens on. */
  seconds: number;
  /** The least it can be set to. Zero, shown as Off, unless the time is for starting a timer now. */
  min?: number;
  /** The usual rests, unless what's set here isn't a rest between sets. */
  presets?: number[];
};

/** Setting a rest time, or an interval's work time. */
export function RestDial({ title = 'Rest Timer', seconds, min = 0, presets = REST_PRESETS, ...sheet }: RestProps) {
  return (
    <DialSheet
      {...sheet}
      title={title}
      value={seconds}
      from={min}
      to={REST_MOST}
      step={REST_STEP}
      long={LONG}
      nudge={15}
      say={restTitle}
      presets={presets.filter((preset) => preset >= min)}
    />
  );
}

/** A rest time as it's written on a row or a chip. */
export function restTitle(seconds: number) {
  return seconds === 0 ? 'Off' : formatDuration(seconds);
}

type OwnProps = Pick<RestProps, 'visible' | 'onClose'> & {
  /** The time set here, or null while it follows `fallback`. */
  own: number | null;
  fallback: number;
  onChange: (seconds: number | null) => void;
};

/** For a rest time that follows another until it's set: an exercise's own, or one template's. */
export function OwnRestDial({ visible, onClose, own, fallback, onChange }: OwnProps) {
  return (
    <RestDial
      visible={visible}
      onClose={onClose}
      seconds={own ?? fallback}
      action="Done"
      onDone={onChange}
      other={own == null ? undefined : { title: `Use Default (${restTitle(fallback)})`, onPress: () => onChange(null) }}
    />
  );
}

function Dial({
  title,
  value,
  from,
  to,
  step,
  long,
  nudge,
  say,
  presets,
  action,
  onDone,
  other,
}: Omit<DialProps, 'visible' | 'onClose'>) {
  const paper = usePaper();
  const still = useReducedMotion();
  const [shown, setShown] = useState(() => Math.min(Math.max(value, from), to));
  const rule = useRule(shown, step);

  const jump = (next: number) => {
    setShown(next);
    sendRule(rule, next, step, still);
  };

  return (
    <>
      {/* Quieter as one picture: its letters touch, and where two that can be seen through do, it's brighter. */}
      <View needsOffscreenAlphaCompositing style={[styles.shown, shown === 0 && styles.off]}>
        <Text allowFontScaling={false} style={[styles.value, { color: paper.ink }]}>
          {say(shown)}
        </Text>
      </View>
      <Ruler
        rule={rule}
        from={from}
        to={to}
        step={step}
        long={long}
        on={paper.sheet}
        onChange={setShown}
        label={title}
        text={say(shown)}
        onNudge={(by) => jump(Math.min(Math.max(shown + by * nudge, from), to))}
      />
      <Picks
        spread
        label={title}
        options={presets.map((preset) => ({ value: String(preset), title: say(preset) }))}
        value={String(shown)}
        onChange={(preset) => jump(Number(preset))}
      />
      <View style={styles.actions}>
        <GoButton
          kind="done"
          title={action}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onDone(shown);
          }}
        />
        {other && <SheetButton title={other.title} tone="cancel" onPress={other.onPress} />}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  title: { textAlign: 'center', paddingTop: 16, paddingHorizontal: 20 },
  shown: { marginTop: -18, marginBottom: -14 },
  off: { opacity: 0.62 },
  value: {
    textAlign: 'center',
    fontSize: 104,
    lineHeight: 124,
    fontWeight: '700',
    letterSpacing: -5,
    fontVariant: ['tabular-nums'],
  },
  actions: { marginTop: 10, gap: 4 },
});
