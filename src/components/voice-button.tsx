import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import { headerIcon } from '@/components/tap-target';
import { spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { useSettings } from '@/db/use-query';
import { fadeIn, fadeOut } from '@/lib/motion';
import { voiceLevel } from '@/lib/voice-level';
import { useVoiceState } from '@/lib/voice-state';

/** What can be said, as the Voice Commands sheet lists it, with weights in the person's own unit. */
const commands = (unit: Unit) => [
  {
    title: 'Sets',
    said: [
      unit === 'lb' ? 'Log 175 pounds for 8' : 'Log 80 kilos for 8',
      'Log 12 reps at RPE 8',
      'Just log',
      unit === 'lb' ? 'Add 200 pounds' : 'Add 90 kilos',
      'Add a set',
      'Change to 7 reps',
      'RPE 9',
      'Remove set',
    ],
  },
  { title: 'Exercises', said: ['Next exercise', 'Add bench press'] },
  { title: 'Rest & Workout', said: ['Skip rest', 'Rest 2 minutes', 'Undo', 'Finish workout'] },
];

/** How long the check stays after a command is done. */
const DONE_FOR = 800;

/**
 * The workout's microphone, in its header while Voice Logging is on: listening, with a spark for what does the
 * hearing, or paused for this workout. While someone speaks it becomes four bars that follow the voice, and a
 * check for a moment once a command is done. A tap pauses or listens again; a long press lists what can be said.
 */
export function VoiceButton({ paused, onPress }: { paused: boolean; onPress: () => void }) {
  const c = useColors();
  const unit = useSettings()?.unit ?? 'kg';
  const [open, setOpen] = useState(false);
  const { speaking, doneAt } = useVoiceState();
  // The command whose check has had its moment.
  const [over, setOver] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setOver(doneAt), DONE_FOR);
    return () => clearTimeout(timer);
  }, [doneAt]);
  const done = doneAt !== 0 && over !== doneAt;
  const shown = paused ? 'paused' : done ? 'done' : speaking ? 'speaking' : 'listening';
  return (
    <>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Voice Logging"
        accessibilityState={{ checked: !paused }}
        accessibilityActions={[{ name: 'longpress', label: 'Voice Commands' }]}
        onAccessibilityAction={() => setOpen(true)}
        onPress={() => {
          Haptics.selectionAsync();
          onPress();
        }}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setOpen(true);
        }}
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={styles.slot}>
          <Animated.View key={shown} entering={fadeIn(120)} exiting={fadeOut(120)} style={styles.layer}>
            {shown === 'paused' ? (
              <Icon ios="mic.slash" android="mic_off" color={c.textSecondary} />
            ) : shown === 'done' ? (
              <Icon ios="checkmark.circle.fill" android="check_circle" color={c.accent} />
            ) : shown === 'speaking' ? (
              <Bars color={c.accent} />
            ) : (
              <View>
                <Icon ios="mic.fill" android="mic" color={c.accent} />
                <View style={styles.spark}>
                  <Icon ios="sparkle" android="auto_awesome" size={11} color={c.accent} />
                </View>
              </View>
            )}
          </Animated.View>
        </View>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Voice Commands">
        {commands(unit).map((group) => (
          <View key={group.title}>
            <Text style={[styles.group, { color: c.textSecondary }]}>{group.title}</Text>
            <SheetGroup>
              {group.said.map((said, i) => (
                <SheetRow key={said} title={`“${said}”`} />
              ))}
            </SheetGroup>
          </View>
        ))}
      </Sheet>
    </>
  );
}

/** Each bar's share of the voice's level, for a shape rather than four the same. */
const SHARES = [0.55, 1, 0.75, 0.4];

/** Four thin bars that follow how loud the voice is; still with Reduce Motion on. */
function Bars({ color }: { color: string }) {
  const still = useReducedMotion();
  return (
    <View style={styles.bars}>
      {SHARES.map((share) => (
        <Bar key={share} share={share} color={color} still={still} />
      ))}
    </View>
  );
}

function Bar({ share, color, still }: { share: number; color: string; still: boolean }) {
  const style = useAnimatedStyle(() => ({
    height: still ? 4 + 8 * share : withTiming(4 + 12 * share * voiceLevel.get(), { duration: 90 }),
  }));
  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  button: { ...headerIcon, alignItems: 'center' },
  spark: { position: 'absolute', top: -4, right: -7 },
  slot: { width: 28, height: 28 },
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 18 },
  bar: { width: 3, borderRadius: 1.5 },
  group: { fontSize: 13, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xs },
});
