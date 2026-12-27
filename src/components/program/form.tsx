import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { usePage } from '@/components/page/page';
import { EDGE, words } from '@/components/tabs/parts';
import { equipments, trainingGoals, type Equipment, type TrainingGoal, type Unit } from '@/db/types';
import { experiences, MAX_DAYS, MIN_DAYS, type Experience } from '@/lib/ai-protocol';
import { equipmentLabel, trainingGoalLabel } from '@/lib/labels';
import { nextGear, weighedGear, type Gear } from '@/lib/program-lifts';

import { Piece, PIECE, Track } from './choices';
import { ProgramLifter } from './lifter';

const levels = experiences.map((value) => ({
  value,
  title: { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }[value],
}));
const dayCounts = Array.from({ length: MAX_DAYS - MIN_DAYS + 1 }, (_, i) => MIN_DAYS + i).map((value) => ({
  value,
  title: String(value),
  said: `${value} days a week`,
}));

/** What a program is built from. */
export type Wanted = { goal: TrainingGoal; days: number; experience: Experience; equipment: Equipment[] };

type Props = Wanted & {
  unit: Unit;
  /** How far under the page's heading it starts. */
  under: number;
  onChange: (next: Partial<Wanted>) => void;
};

/**
 * What a program is for, beside our lifter, who trains for it: with each thing there is to train with in turn, and heavier
 * the longer someone has trained. What's chosen is seen in what they do.
 */
export function ProgramForm({ goal, days, experience, equipment, unit, under, onChange }: Props) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { heading, tall, rests } = usePage();
  const [gear, setGear] = useState<Gear | null>(() => nextGear(goal, equipment, null));
  /** A finger had them take it, so it's felt in their hands. */
  const asked = useRef(false);
  const take = (next: Gear | null, byHand = true) => {
    asked.current = byHand;
    setGear(next);
  };

  const chooseGoal = (next: TrainingGoal) => {
    if (next === goal) return;
    Haptics.selectionAsync();
    onChange({ goal: next });
    take(nextGear(next, equipment, null));
  };
  const toggle = (piece: Equipment) => {
    Haptics.selectionAsync();
    const on = !equipment.includes(piece);
    const next = on ? [...equipment, piece] : equipment.filter((other) => other !== piece);
    onChange({ equipment: next });
    if (piece === 'other') return;
    if (on) take(piece);
    else if (piece === gear) take(nextGear(goal, next, piece));
  };

  // As large as leaves the first of what they train with in sight, over the button.
  const room = tall - heading - TITLE - under - STAGE.top - PIECES - PIECE - 22 - BUTTON - rests;
  const by = Math.min(1.1, Math.max(0.8, Math.min(width / 390, room / STAGE.height)));
  const [wide, high] = [STAGE.width, STAGE.height].map((v) => Math.round(v * by));
  return (
    <View>
      <View style={[styles.stage, { height: high }]}>
        <View style={[styles.lifter, { right: -STAGE.past * by }]}>
          <ProgramLifter
            key={`${wide} ${high}`}
            goal={goal}
            gear={gear}
            experience={experience}
            unit={unit}
            idle={equipment.length === 0}
            width={wide}
            height={high}
            onHeld={() => {
              if (asked.current) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              asked.current = false;
            }}
            onDone={() => take(nextGear(goal, equipment, gear), false)}
            onTap={() => {
              Haptics.selectionAsync();
              take(nextGear(goal, equipment, gear));
            }}
          />
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Goal" style={styles.goals}>
          {trainingGoals.map((own) => (
            <Pressable
              key={own}
              accessibilityRole="radio"
              accessibilityState={{ checked: own === goal }}
              onPress={() => chooseGoal(own)}
              style={({ pressed }) => [styles.goal, pressed && styles.pressed]}>
              <Animated.Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.1}
                style={[
                  styles.goalName,
                  { fontSize: 28 * Math.min(1, width / 390), color: own === goal ? paper.ink : paper.faint },
                ]}>
                {trainingGoalLabel[own]}
              </Animated.Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.pieces}>
        {equipments.map((piece) => (
          <Piece
            key={piece}
            title={equipmentLabel[piece]}
            on={equipment.includes(piece)}
            held={piece === gear}
            onPress={() => toggle(piece)}
          />
        ))}
      </View>
      <Track
        label="Experience"
        options={levels}
        value={experience}
        onChange={(next) => {
          onChange({ experience: next });
          take(weighedGear(equipment, gear));
        }}
        style={styles.levels}
      />
      <View style={styles.days}>
        <Track
          label="Days a week"
          options={dayCounts}
          value={days}
          onChange={(next) => onChange({ days: next })}
          style={styles.counts}
        />
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          maxFontSizeMultiplier={1.15}
          style={[words.text, { color: paper.dim }]}>
          days a week
        </Text>
      </View>
    </View>
  );
}

/** The lifter's picture on a screen 390 wide, and how far past its right edge that goes: they stand clear of the goals. */
const STAGE = { width: 300, height: 344, past: 26, top: 0 };
/** How far what they train with is under them; and the page's title, and the button at its foot. */
const PIECES = 8;
const TITLE = 40;
const BUTTON = 64;

const styles = StyleSheet.create({
  stage: { marginTop: STAGE.top, overflow: 'hidden' },
  lifter: { position: 'absolute', top: 0 },
  goals: { position: 'absolute', left: 0, top: 20, alignItems: 'flex-start' },
  goal: { height: 48, paddingLeft: EDGE, paddingRight: 14, justifyContent: 'center' },
  goalName: { fontWeight: '700', letterSpacing: -0.78, transitionProperty: 'color', transitionDuration: 200 },
  pressed: { opacity: 0.6 },
  pieces: { marginTop: PIECES, paddingHorizontal: EDGE, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  levels: { marginTop: 28, marginHorizontal: EDGE },
  days: { marginTop: 20, marginHorizontal: EDGE, flexDirection: 'row', alignItems: 'center', gap: 14 },
  counts: { flex: 1 },
});
