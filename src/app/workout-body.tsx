import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { Page, usePage } from '@/components/page/page';
import { Fact, Picks } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { Worked } from '@/components/tabs/turntable';
import { getWorkoutWork } from '@/db/recommend';
import { useQuery } from '@/db/use-query';
import { muscleLabel } from '@/lib/labels';
import { bodyMuscles, facingOf, roundSets, workedMuscles, type BodyMuscle } from '@/lib/muscle-progress';
import type { ExerciseWork } from '@/lib/recommend';
import { besideBody, isSeen } from '@/lib/tabs/beside';
import { standOf } from '@/lib/tabs/stand';
import { WHOLE } from '@/lib/tabs/turntable';

/** What a workout did for each muscle, on all of the body: turned by a finger or to a side, or one muscle picked. */
export default function WorkoutBodyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const work = useQuery((db) => getWorkoutWork(db, id), [id]);
  return (
    <Page over={false} leave="close" titled title="Sets per Muscle">
      {work && <Trained work={work} />}
    </Page>
  );
}

const sides = [
  { value: 'front', title: 'Front' },
  { value: 'back', title: 'Back' },
] as const;

/** The body starts so far up under the bar, over the words it's turned with. */
const UNDER = 12;
const TURNS = 44;
const OVER = 8;
/** It takes no more of the width than this, for the numbers to have the rest. */
const WIDE = 0.78;
/** A number and its muscle's name, and the least room between two. */
const SAID = 58;
const APART = 74;
/** The rest of the muscles are this much as lit while one's picked. */
const REST = 0.16;

function Trained({ work }: { work: ExerciseWork[] }) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { bar, rests, tall } = usePage();
  const stand = useMemo(() => standOf(work), [work]);
  const [facing, setFacing] = useState({ radians: stand.facing });
  const [behind, setBehind] = useState(stand.facing !== 0);
  const [picked, setPicked] = useState<BodyMuscle | null>(null);

  const from = bar - UNDER;
  const room = tall - rests - TURNS - OVER - from;
  const k = Math.min(room / WHOLE.height, (width * WIDE) / WHOLE.width);
  const beside = useMemo(() => besideBody(workedMuscles(work), APART / k), [work, k]);
  const glow = useMemo(
    () => stand.glow.map((share, i) => (picked === null || bodyMuscles[i] === picked ? share : share * REST)),
    [stand, picked],
  );

  const pick = (muscle: BodyMuscle | null) => {
    if (muscle !== picked) Haptics.selectionAsync();
    setPicked(muscle);
  };
  const pool = paper.dark ? '#1D1618' : '#FFFFFF';
  return (
    <>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { experimental_backgroundImage: `radial-gradient(62% 38% at 50% 46%, ${pool}, ${pool}00)` }]}
      />
      <View style={[styles.body, { top: from + (room - WHOLE.height * k) / 2 }]}>
        <Worked
          as="whole"
          glow={glow}
          facing={facing}
          arrives
          onSide={setBehind}
          onPick={(id) => {
            const muscle = bodyMuscles[id - 1];
            pick(muscle !== picked && beside.some((one) => one.muscle === muscle) ? muscle : null);
          }}
          label="Body"
          style={{ width: WHOLE.width * k, height: WHOLE.height * k }}
        />
        {beside.map(({ muscle, sets, side, at }) => {
          const on = muscle === picked;
          const lit = picked === null ? isSeen(muscle, behind) : on;
          return (
            <Animated.View
              key={muscle}
              style={[
                styles.said,
                { top: at * k - SAID / 2, [side]: EDGE, opacity: lit ? 1 : 0.3, transitionProperty: 'opacity', transitionDuration: 250 },
              ]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${muscleLabel[muscle]}, ${roundSets(sets)} ${sets === 1 ? 'set' : 'sets'}`}
                accessibilityState={{ selected: on }}
                hitSlop={{ top: 6, bottom: 6, left: EDGE, right: EDGE }}
                onPress={() => {
                  pick(on ? null : muscle);
                  if (!on) setFacing({ radians: facingOf(muscle) });
                }}
                style={({ pressed }) => [side === 'right' && styles.right, pressed && styles.pressed]}>
                <Fact>{roundSets(sets)}</Fact>
                <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, { color: paper.dim }]}>
                  {muscleLabel[muscle]}
                </Text>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      <Picks
        label="Seen From"
        options={sides}
        value={behind ? 'back' : 'front'}
        onChange={(side) => setFacing({ radians: side === 'back' ? Math.PI : 0 })}
        style={[styles.sides, { bottom: rests }]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: { position: 'absolute', left: 0, right: 0 },
  said: { position: 'absolute' },
  right: { alignItems: 'flex-end' },
  pressed: { opacity: 0.55 },
  sides: { position: 'absolute', left: 0, right: 0, justifyContent: 'center', gap: 28 },
});
