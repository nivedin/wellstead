import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAiConsent } from '@/components/ai-consent';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { QuietButton } from '@/components/quiet-button';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery } from '@/db/use-query';
import { canReview, getWorkoutReview } from '@/db/workout-review';
import { fadeIn } from '@/lib/motion';
import { adviceOf, sentenceText } from '@/lib/workout-review-protocol';

type Props = {
  workoutId: string;
  /** Whether it has heart rate, which may then be allowed too. */
  heart: boolean;
  style?: StyleProp<ViewStyle>;
};

/** AI Review of a finished workout; once it's been reviewed, what to do next time, which opens the review. */
export function AiReviewEntry({ workoutId, heart, style }: Props) {
  const paper = usePaper();
  const [ask, consentSheet] = useAiConsent();
  const state = useQuery(
    async (db) => ({
      able: await canReview(db, workoutId),
      kept: await getWorkoutReview(db, workoutId),
      signedIn: (await getAccount(db)) !== null,
    }),
    [workoutId],
    { tables: ['workout', 'workout_exercise', 'workout_set', 'workout_review', ...accountTables], keep: true },
  );
  if (!state?.able) return null;

  const start = async () => {
    Haptics.selectionAsync();
    // Signed out, there's nothing to allow yet: the page asks to sign in first.
    if (!state.signedIn) return router.push({ pathname: '/workout-review', params: { id: workoutId } });
    const may = await ask('AI Review', { heart });
    if (may) router.push({ pathname: '/workout-review', params: { id: workoutId, allowed: may.heart ? 'heart' : 'only' } });
  };

  if (!state.kept) {
    return (
      <View style={style}>
        <QuietButton title="AI Review" onPress={start} />
        {consentSheet}
      </View>
    );
  }
  const { review } = state.kept;
  // With nothing to do differently, how it went.
  const line = adviceOf(review) || sentenceText(review.sentences[0].parts);
  return (
    <Animated.View entering={fadeIn(200)} style={style}>
      <PressScale
        scale={0.98}
        accessibilityLabel={`AI Review. ${line}`}
        onPress={() => {
          Haptics.selectionAsync();
          router.push({ pathname: '/workout-review', params: { id: workoutId } });
        }}
        style={[styles.row, { backgroundColor: paper.quiet }]}>
        <View style={styles.words}>
          <Text style={[styles.title, { color: paper.ink }]}>AI Review</Text>
          <Text numberOfLines={3} style={[styles.line, { color: paper.dim }]}>
            {line}
          </Text>
        </View>
        <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.dim} />
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 28,
    borderCurve: 'continuous',
    paddingVertical: 16,
    paddingLeft: 22,
    paddingRight: 18,
  },
  words: { flex: 1, gap: 2 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  line: { fontSize: 17, lineHeight: 22 },
});
