import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAiConsent } from '@/components/ai-consent';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { QuietButton } from '@/components/quiet-button';
import { HEADING_SCALE, words } from '@/components/tabs/parts';
import { clientOf } from '@/db/owner';
import { getAccount } from '@/db/sync';
import { useDb } from '@/db/use-db';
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

/** AI Review of a finished workout; once it's been reviewed, what to do next time, which opens the review. A client's has none. */
export function AiReviewEntry(props: Props) {
  return clientOf(useDb()) === null ? <Entry {...props} /> : null;
}

function Entry({ workoutId, heart, style }: Props) {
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
    if (may)
      router.push({ pathname: '/workout-review', params: { id: workoutId, allowed: may.heart ? 'heart' : 'only' } });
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`AI Review. ${line}`}
        onPress={() => {
          Haptics.selectionAsync();
          router.push({ pathname: '/workout-review', params: { id: workoutId } });
        }}
        style={({ pressed }) => pressed && styles.pressed}>
        <View style={styles.heading}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.title, { color: paper.ink }]}>
            AI Review
          </Text>
          <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />
        </View>
        <Text numberOfLines={3} style={[words.text, { color: paper.dim }]}>
          {line}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 6 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  pressed: { opacity: 0.55 },
});
