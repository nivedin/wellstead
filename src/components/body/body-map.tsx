import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useBodyLook } from '@/components/body/body-look';
import { BodyView } from '@/components/body/body-view';
import { SectionHeading } from '@/components/section-heading';
import { radius, spacing, useColors } from '@/constants/theme';
import { getMuscleLog } from '@/db/recommend';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { setRange, type MainMuscle } from '@/lib/ai-protocol';
import { addDays, startOfDay } from '@/lib/days';
import { muscleLabel } from '@/lib/labels';
import {
  bodyMuscles,
  facingOf,
  muscleProgress,
  rangePlace,
  roundSets,
  type BodyMuscle,
  type MuscleProgress,
} from '@/lib/muscle-progress';
import { useNow } from '@/lib/use-now';

const BODY_HEIGHT = 420;
/** Started on, a muscle shows clearly straight away, then deepens to the full accent at 100%. */
const FIRST_HEAT = 0.3;
const SELECTED_HEAT = 0.5;
/** A bar runs to half again the top of the range, so it shows how far past it a muscle went. */
const BAR_REACH = 1.5;
const BAR_WIDTH = 76;

/** The main muscles beside the body, each near its height on it: the front's left, the back's right. */
const flank: { muscle: MainMuscle; side: 'left' | 'right'; top: number }[] = [
  { muscle: 'shoulders', side: 'left', top: 48 },
  { muscle: 'chest', side: 'left', top: 118 },
  { muscle: 'quads', side: 'left', top: 238 },
  { muscle: 'back', side: 'right', top: 86 },
  { muscle: 'glutes', side: 'right', top: 185 },
  { muscle: 'hamstrings', side: 'right', top: 250 },
];

function lastTrained(hours: number) {
  if (hours === Infinity) return 'Not trained lately';
  if (hours < 24) return 'Today';
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

function heatOf({ done }: MuscleProgress) {
  return done === 0 ? 0 : FIRST_HEAT + (1 - FIRST_HEAT) * Math.min(1, done);
}

/** The last seven days' training on a body that turns, with the main muscles' sets beside it. */
export function BodyMap() {
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const settings = useSettings();
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today], {
    tables: workoutTables,
    paused: !useIsFocused(),
  });
  const [selected, setSelected] = useState<BodyMuscle | null>(null);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);

  const goal = settings?.training_goal;
  const progress = useMemo(() => (log && goal ? muscleProgress(log, goal, now) : []), [log, goal, now]);
  const look = useBodyLook();
  const tints = useMemo(
    () =>
      progress.map((p) => ({
        heat: p.muscle === selected ? Math.max(heatOf(p), SELECTED_HEAT) : heatOf(p),
        faded: selected !== null && p.muscle !== selected,
      })),
    [progress, selected],
  );

  // The body starts drawing straight away; its figures wait for the week's training.
  const range = log && goal ? setRange[goal] : null;
  const setsOf = (muscle: BodyMuscle) => progress.find((p) => p.muscle === muscle)?.sets ?? 0;
  const shown = progress.find((p) => p.muscle === selected);

  const select = (muscle: BodyMuscle | null) => {
    if (muscle !== selected) Haptics.selectionAsync();
    setSelected(muscle);
  };

  const choose = (muscle: BodyMuscle) => {
    select(muscle === selected ? null : muscle);
    if (muscle !== selected) setFacing({ radians: facingOf(muscle) });
  };

  const detail = () => {
    if (shown) return `${shown.rested ? 'Rested' : 'Recovering'} · ${lastTrained(shown.hoursRested)}`;
    if (!range) return undefined;
    const inRange = flank.filter(({ muscle }) => rangePlace(setsOf(muscle), range) === 'in').length;
    return `${inRange} of ${flank.length} in range`;
  };

  return (
    <View style={styles.map}>
      <SectionHeading title={shown ? muscleLabel[shown.muscle] : 'Last 7 Days'} detail={detail()} />
      <View style={styles.stage}>
        <BodyView
          look={look}
          muscles={tints}
          facing={facing}
          onPick={(id) => select(bodyMuscles[id - 1] ?? null)}
          style={StyleSheet.absoluteFill}
        />
        {range &&
          flank.map(({ muscle, side, top }) => (
            <MuscleButton
              key={muscle}
              muscle={muscle}
              sets={setsOf(muscle)}
              range={range}
              side={side}
              top={top}
              selected={muscle === selected}
              onPress={() => choose(muscle)}
            />
          ))}
      </View>
    </View>
  );
}

/** A muscle's sets, over a bar with the goal's range marked on it. */
function MuscleButton({
  muscle,
  sets,
  range,
  side,
  top,
  selected,
  onPress,
}: {
  muscle: BodyMuscle;
  sets: number;
  range: readonly [number, number];
  side: 'left' | 'right';
  top: number;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const [low, high] = range;
  const reach = high * BAR_REACH;
  const share = (n: number) => `${(Math.min(n, reach) / reach) * 100}%` as const;
  const place = rangePlace(sets, range);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${muscleLabel[muscle]}, ${roundSets(sets)} sets of ${low} to ${high}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.muscle,
        side === 'left' ? styles.left : styles.right,
        { top, opacity: pressed ? 0.6 : 1 },
      ]}>
      <Text
        maxFontSizeMultiplier={1.3}
        style={[styles.muscleName, { color: selected ? c.accent : c.textSecondary }]}
        numberOfLines={1}>
        {muscleLabel[muscle]}
      </Text>
      <Text maxFontSizeMultiplier={1.3} style={[styles.sets, { color: c.text }]}>
        {roundSets(sets)}
      </Text>
      <View style={[styles.bar, { backgroundColor: c.track }]}>
        <View style={[styles.band, { left: share(low), width: share(high - low), backgroundColor: c.track }]} />
        <View
          style={[
            styles.fill,
            {
              width: share(sets),
              backgroundColor: place === 'over' ? c.accentPale : c.accent,
              opacity: place === 'under' ? 0.55 : 1,
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  map: { gap: spacing.sm },
  stage: { height: BODY_HEIGHT },
  muscle: { position: 'absolute', minWidth: BAR_WIDTH, minHeight: 44 },
  left: { left: 0, alignItems: 'flex-start' },
  right: { right: 0, alignItems: 'flex-end' },
  muscleName: { fontSize: 13 },
  sets: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bar: { width: BAR_WIDTH, height: 4, marginTop: 6, borderRadius: radius.pill, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: radius.pill },
});
