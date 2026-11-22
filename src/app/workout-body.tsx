import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBodyLook } from '@/components/body/body-look';
import { BodyView } from '@/components/body/body-view';
import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';
import { getWorkoutWork } from '@/db/recommend';
import { useQuery } from '@/db/use-query';
import { muscleLabel } from '@/lib/labels';
import {
  bodyMuscles,
  facingOf,
  facingWorked,
  roundSets,
  workedMuscles,
  type BodyMuscle,
} from '@/lib/muscle-progress';

/** The muscle that did least still shows clearly; the one that did most is fully lit. */
const LEAST_HEAT = 0.35;
/** It comes round to face you. */
const TURN_IN = 0.7;

/** A workout's muscles on the body, full screen: dragged round, turned to a side, or one muscle picked. */
export default function WorkoutBodyScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const work = useQuery((db) => getWorkoutWork(db, id), [id]);
  const worked = useMemo(() => workedMuscles(work ?? []), [work]);
  const look = useBodyLook();
  const [selected, setSelected] = useState<BodyMuscle | null>(null);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);
  const [back, setBack] = useState(false);
  const side = facingWorked(worked);

  const tints = useMemo(() => {
    const most = worked[0]?.sets ?? 1;
    return bodyMuscles.map((muscle) => {
      const sets = worked.find((w) => w.muscle === muscle)?.sets ?? 0;
      return {
        heat: sets > 0 ? LEAST_HEAT + (1 - LEAST_HEAT) * (sets / most) : 0,
        faded: selected !== null && muscle !== selected,
      };
    });
  }, [worked, selected]);

  const select = (muscle: BodyMuscle | null) => {
    if (muscle !== selected) Haptics.selectionAsync();
    setSelected(muscle);
  };

  const turn = (toBack: boolean) => {
    if (toBack !== back) Haptics.selectionAsync();
    setFacing({ radians: toBack ? Math.PI : 0 });
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.background, paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => router.back()}
          hitSlop={8}
          style={({ pressed }) => [styles.close, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}>
          <Icon ios="xmark" android="close" size={15} color={c.text} weight="bold" />
        </Pressable>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        <View style={[styles.sides, { backgroundColor: c.surface }]}>
          {(['Front', 'Back'] as const).map((label) => {
            const on = (label === 'Back') === back;
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => turn(label === 'Back')}
                style={[styles.side, on && { backgroundColor: c.accentTint }]}>
                <Text style={[styles.sideText, { color: on ? c.onTint : c.textSecondary }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {work && (
        <BodyView
          look={look}
          muscles={tints}
          facing={facing}
          startAt={side - TURN_IN}
          onPick={(picked) => {
            const muscle = bodyMuscles[picked - 1];
            select(worked.some((w) => w.muscle === muscle) ? muscle : null);
          }}
          onReady={() => setFacing({ radians: side })}
          onSide={setBack}
          style={styles.body}
        />
      )}

      <View style={[styles.muscles, { paddingBottom: insets.bottom + spacing.md }]}>
        {worked.map(({ muscle, sets }) => {
          const on = muscle === selected;
          return (
            <Pressable
              key={muscle}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                select(on ? null : muscle);
                if (!on) setFacing({ radians: facingOf(muscle) });
              }}
              style={({ pressed }) => [
                styles.muscle,
                { backgroundColor: on ? c.accentFill : c.surface, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Text style={[styles.muscleName, { color: on ? '#FFFFFF' : c.text }]} numberOfLines={1}>
                {muscleLabel[muscle]}
              </Text>
              <Text style={[styles.muscleSets, { color: on ? 'rgba(255, 255, 255, 0.8)' : c.textSecondary }]}>
                {roundSets(sets)} {sets === 1 ? 'set' : 'sets'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  sides: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  side: { minWidth: 56, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, justifyContent: 'center' },
  sideText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  body: { flex: 1 },
  muscles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.md },
  muscle: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 56,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    justifyContent: 'center',
    gap: 2,
  },
  muscleName: { fontSize: 15, fontWeight: '700' },
  muscleSets: { fontSize: 13, fontVariant: ['tabular-nums'] },
});
