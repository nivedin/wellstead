import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Quiet } from '@/components/page/parts';
import { PR, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { ExerciseKind, Unit, WorkoutSet } from '@/db/types';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { readSet } from '@/lib/past-workout';

type Props = {
  set: Pick<WorkoutSet, 'tag' | 'weight_kg' | 'reps' | 'seconds' | 'rpe'>;
  label: string;
  /** Which it is, aloud. */
  said: string;
  kind: ExerciseKind;
  unit: Unit;
  record?: boolean;
};

/** A set as it was done. */
export function SetLine({ set, label, said, kind, unit, record = false }: Props) {
  const c = useColors();
  const paper = usePaper();
  const warmup = set.tag === 'warmup';
  const { figure, unit: its } = readSet(set, kind, unit);
  // "kg × 8": the reps are a figure too.
  const [word, reps] = its.split(' × ');
  return (
    <View
      accessible
      accessibilityLabel={[said, `${figure} ${its}`, set.rpe !== null && `RPE ${set.rpe}`, record && 'Record']
        .filter(Boolean)
        .join(', ')}
      style={styles.line}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[
          words.text,
          words.strong,
          styles.label,
          { color: set.tag === 'drop' || set.tag === 'failure' ? c.accent : paper.dim },
        ]}>
        {label}
      </Text>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.did, { color: warmup ? paper.dim : paper.ink }, warmup && words.strong]}>
        {figure}
        {word !== '' && <Quiet>{reps === undefined ? ` ${word}` : ` ${word} × `}</Quiet>}
        {reps}
        {set.rpe !== null && <Quiet small>{`   @${set.rpe}`}</Quiet>}
      </Text>
      {record && <PR />}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: 40, flexDirection: 'row', alignItems: 'center' },
  label: { width: 36 },
  did: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
});
