import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiButton, AiCard, AiEyebrow, AiSentence } from '@/components/ai-card';
import { AiReport } from '@/components/ai-report';
import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';
import {
  applyReview,
  computeWeekReview,
  finishReview,
  getStoredReview,
  reviewedWeek,
  storeReview,
  type StoredReview,
} from '@/db/review';
import { getSettings, updateSetting } from '@/db/settings';
import { getAccount } from '@/db/sync';
import { accountTables, useQuery, useSettings } from '@/db/use-query';
import { ApiError } from '@/lib/account';
import { aiBlocked, aiConsent, aiOff, requestReview } from '@/lib/ai';
import { setRange, type ReviewChange, type ReviewRequest } from '@/lib/ai-protocol';
import { weekFacts, weekSentences } from '@/lib/ai-sentences';
import { addDays, weekdayName } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { muscleLabel } from '@/lib/labels';
import { noneLeft, offerPlus, type PlusContext } from '@/lib/plus';

const sets = (n: number) => `${n} ${n === 1 ? 'Set' : 'Sets'}`;

/** A change as a title and the value beside it. */
function describe(change: ReviewChange, request: ReviewRequest): { title: string; value: string } {
  if (change.kind === 'move_day') {
    const template = request.schedule.find((d) => d.weekday === change.from)?.template;
    return {
      title: template === undefined ? weekdayName(change.from) : request.templates[template].name,
      value: `${weekdayName(change.from)} → ${weekdayName(change.to)}`,
    };
  }
  const exercise = request.exercises[change.exercise].name;
  const template = request.templates[change.template].name;
  if (change.kind === 'add_exercise') {
    return { title: `${template} · ${exercise}`, value: `+ ${change.sets} × ${change.reps}` };
  }
  if (change.kind === 'swap') {
    return { title: `${template} · ${exercise}`, value: `→ ${request.exercises[change.to].name}` };
  }
  return {
    title: `${template} · ${exercise}`,
    value: `${change.kind === 'add_sets' ? '+' : '−'}${sets(change.sets)}`,
  };
}

/** Wellstead Plus: the week just gone, its facts worked out here, and changes from Claude once asked for. */
export default function ReviewScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  const [weekStart] = useState(() => reviewedWeek(Date.now()));
  const stored = useQuery(
    async (db): Promise<StoredReview> =>
      (await getStoredReview(db, weekStart)) ?? {
        week: await computeWeekReview(db, weekStart),
        review: null,
        done: false,
      },
    [weekStart],
    { tables: ['weekly_review'] },
  );
  const [confirm, confirmSheet] = useConfirm();
  const [asking, setAsking] = useState(false);
  /** Why asking failed: the server said so, and nothing was used, or it didn't answer. */
  const [failed, setFailed] = useState<'answered' | 'silent' | null>(null);
  const [skipped, setSkipped] = useState<number[]>([]);

  if (!settings || signedIn === undefined || !stored) return null;
  const { week, review } = stored;
  const { request } = week;
  const [low, high] = setRange[request.goal];

  const range = `${new Date(weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(
    addDays(weekStart, 6),
  ).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  const say = (title: string, message?: string) =>
    confirm({ title, message, action: 'OK', destructive: false, cancel: false });

  const ask = async (): Promise<void> => {
    // As stored: carrying on after the paywall runs this again from the render it began in.
    if (!(await getSettings(db)).ai_consent) {
      const agreed = await confirm({ title: aiConsent, action: 'Continue', destructive: false });
      if (!agreed) return;
      await updateSetting(db, 'ai_consent', true);
    }
    setFailed(null);
    setAsking(true);
    try {
      const answer = await requestReview(request);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await storeReview(db, weekStart, week, answer);
    } catch (error) {
      setAsking(false);
      if (noneLeft(error)) {
        const context: PlusContext = { from: 'review', week: range, chips: weekFacts(week) };
        if (await offerPlus(error, context, say, 'You’ve used your free review.')) await ask();
      } else if (aiBlocked(error)) {
        await confirm({ title: aiOff, action: 'OK', destructive: false, cancel: false });
      } else {
        setFailed(error instanceof ApiError ? 'answered' : 'silent');
      }
    } finally {
      setAsking(false);
    }
  };

  const chosen = review ? review.changes.filter((_, i) => !skipped.includes(i)) : [];
  const finish = async () => {
    if (chosen.length > 0) {
      await applyReview(db, weekStart, week, chosen);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await finishReview(db, weekStart, week);
    }
    router.back();
  };

  const footerPadding = { paddingBottom: spacing.md + insets.bottom };
  const cardSpace = { marginBottom: insets.bottom + spacing.md };

  let action: ReactNode;
  if (review || !week.flagged) {
    action = <Button title={chosen.length > 0 ? 'Apply' : 'Done'} onPress={finish} />;
  } else if (signedIn) {
    action = <Button title="Suggest Changes" onPress={ask} />;
  } else {
    action = <Button title="Sign In to Review" onPress={() => router.push('/settings')} />;
  }

  return (
    <View style={styles.fill}>
      <Stack.Screen
        options={{
          title: 'Weekly Review',
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Cancel" size="small" variant="plain" header onPress={() => router.back()} />
              : undefined,
        }}
      />
      {asking ? (
        <AiCard style={[styles.card, cardSpace]}>
          <View style={styles.cardTop}>
            <AiEyebrow label={`Reviewing ${range}`} working />
            <View style={styles.lines}>
              {weekSentences(week).map((line, i) => (
                <AiSentence key={i} parts={line} size={26} rise delay={i * 400} />
              ))}
            </View>
          </View>
        </AiCard>
      ) : failed ? (
        <Animated.View entering={fadeIn(200)} style={[styles.card, cardSpace]}>
          <AiCard failed style={styles.fill}>
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                {failed === 'answered' && <AiEyebrow label="Nothing was used" />}
                <AiSentence
                  parts={[
                    { text: 'Couldn’t review your week. ', strong: true },
                    {
                      text:
                        failed === 'answered' ? 'Claude didn’t give an answer back.' : 'Claude didn’t answer in time.',
                    },
                  ]}
                />
              </View>
              <AiButton title="Try Again" onPress={ask} />
            </View>
          </AiCard>
        </Animated.View>
      ) : (
        <>
          <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
            <Text style={[styles.week, { color: c.text }]}>{range}</Text>

            {review && (
              <Section title="Changes">
                {review.changes.length === 0 ? (
                  <Row label="No Changes" />
                ) : (
                  review.changes.map((change, i) => {
                    const on = !skipped.includes(i);
                    const { title, value } = describe(change, request);
                    return (
                      <Pressable
                        key={i}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        onPress={() => setSkipped((s) => (on ? [...s, i] : s.filter((x) => x !== i)))}
                        style={({ pressed }) => [
                          styles.change,
                          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
                          { opacity: pressed ? 0.6 : 1 },
                        ]}>
                        <Icon
                          ios={on ? 'checkmark.circle.fill' : 'circle'}
                          android={on ? 'check_circle' : 'radio_button_unchecked'}
                          color={on ? c.accent : c.textSecondary}
                        />
                        <View style={styles.changeText}>
                          <View style={styles.changeLine}>
                            <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={2}>
                              {title}
                            </Text>
                            <Text style={[styles.rowValue, { color: c.accent }]}>{value}</Text>
                          </View>
                          <Text style={[styles.reason, { color: c.textSecondary }]}>{change.reason}</Text>
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </Section>
            )}
            {review && review.changes.length > 0 && (
              <AiReport
                kind="review"
                title="Report These Changes"
                answer={review.changes.map((change) => ({ ...describe(change, request), reason: change.reason }))}
              />
            )}

            <Section title="Sets per Muscle">
              {request.muscles.map((m, i) => {
                const off = m.done < low || m.done > high;
                return (
                  <Row
                    key={m.muscle}
                    first={i === 0}
                    label={muscleLabel[m.muscle]}
                    value={`${m.done} of ${low}–${high}`}
                    strong={off}
                  />
                );
              })}
            </Section>

            {request.stalls.length > 0 && (
              <Section title="Stalled">
                {request.stalls.map((s, i) => (
                  <Row
                    key={s.exercise}
                    first={i === 0}
                    label={request.exercises[s.exercise].name}
                    value={`${Math.max(...s.bests)} ${request.unit}`}
                  />
                ))}
              </Section>
            )}

            {request.missed.length > 0 && (
              <Section title="Missed">
                {request.missed.map((d, i) => {
                  const template = request.schedule.find((s) => s.weekday === d)?.template;
                  return (
                    <Row
                      key={d}
                      first={i === 0}
                      label={weekdayName(d, 'long')}
                      value={template === undefined ? undefined : request.templates[template].name}
                    />
                  );
                })}
              </Section>
            )}
          </ScrollView>
          <View style={[styles.footer, footerPadding]}>{action}</View>
        </>
      )}
      {confirmSheet}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textSecondary }]}>{title}</Text>
      <View style={[styles.group, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function Row({
  label,
  value,
  first = true,
  strong,
}: {
  label: string;
  value?: string;
  first?: boolean;
  strong?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }]}>
      <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={1}>
        {label}
      </Text>
      {value !== undefined && (
        <Text style={[styles.rowValue, { color: strong ? c.accent : c.textSecondary }, strong && styles.strong]}>
          {value}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { flex: 1, marginHorizontal: spacing.md, marginTop: spacing.sm },
  cardBody: { flex: 1, justifyContent: 'space-between' },
  cardTop: { gap: 28 },
  lines: { gap: 22 },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  week: { fontSize: 28, fontWeight: '700' },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', marginLeft: spacing.md },
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowLabel: { flex: 1, fontSize: 17 },
  rowValue: { fontSize: 17 },
  strong: { fontWeight: '600' },
  change: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  changeText: { flex: 1, gap: 4 },
  changeLine: { flexDirection: 'row', gap: spacing.sm },
  reason: { fontSize: 14 },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
});
