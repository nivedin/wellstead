import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { WeekDays } from '@/components/bar/week-days';
import { ClientFinish } from '@/components/clients/finish';
import { BestSets, cameTo, Top } from '@/components/finish';
import { glide, Glides } from '@/components/glide/glide';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Page, PageScroll } from '@/components/page/page';
import { CameTo } from '@/components/past/came-to';
import { HeartRate } from '@/components/past/pulse';
import { EDGE, HEADING_SCALE, RoundButton, Section, words } from '@/components/tabs/parts';
import { AiReviewEntry } from '@/components/workout-review/entry';
import { useColors } from '@/constants/theme';
import { clientOf } from '@/db/owner';
import type { WorkoutRecap } from '@/db/recap';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery, useSettings } from '@/db/use-query';
import { toToday } from '@/lib/after-workout';
import { startOfDay } from '@/lib/days';
import { getFinishPage, readFinishPage, type FinishPage } from '@/lib/finish-page';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { workedMuscles } from '@/lib/muscle-progress';
import { nextLine } from '@/lib/next-template';
import { ofClient } from '@/lib/of-client';
import { workText } from '@/lib/set-change';
import { weekDone } from '@/lib/streak';
import { past, standOf } from '@/lib/tabs/stand';
import { useBack } from '@/lib/use-back';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';
import { useWorkoutHeart } from '@/lib/use-workout-heart';

/** How the workout went, shown once after Finish. */
export default function WorkoutFinish() {
  const client = clientOf(useDb());
  return client === null ? <Finish /> : <ClientFinish client={client} />;
}

/** Done, or Android back, goes on to the week it finished, or Today. */
function Finish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const read = readFinishPage(id);
  const settings = useSettings() ?? read?.settings;
  const loaded = useQuery((db) => getFinishPage(db, id), [id]);
  const data = loaded === undefined ? read?.page : loaded;

  // One way out: Android back does what Done does.
  const week = data?.week ?? false;
  useBack(() => goOn(id, week));

  // No finished workout to sum up, such as one deleted meanwhile: on to the Workout tab, not a blank screen.
  const gone = data === null;
  useEffect(() => {
    if (gone) router.dismissTo('/train');
  }, [gone]);

  return (
    <Page over={false} leave={null} title={data?.summary.name ?? ''} foot={data && <Foot id={id} onDone={() => goOn(id, week)} />}>
      <StatusBar style="auto" />
      {data && settings && (
        <PageScroll showsVerticalScrollIndicator={false}>
          <Finished id={id} data={data} settings={settings} />
        </PageScroll>
      )}
    </Page>
  );
}

function goOn(id: string, week: boolean) {
  // Over this page, not in its place, so what's under it never shows between them.
  if (week) router.push({ pathname: '/week-complete', params: { id } });
  // What it came to is what Today says next.
  else glide({ to: 'today', carry: { name: true, total: true, body: true, go: true }, change: toToday });
}

/** Muscles named under the workout's name. */
const NAMED = 3;

type FinishedProps = { id: string; data: FinishPage; settings: NonNullable<ReturnType<typeof useSettings>> };

function Finished({ id, data, settings }: FinishedProps) {
  const db = useDb();
  const { summary, recap, work, streak, day, days } = data;
  const { unit } = settings;
  const paper = usePaper();
  const trained = weekDone(streak.done, streak.target);
  const heart = useWorkoutHeart({ id, started_at: summary.started_at, ended_at: summary.ended_at }, settings);
  const muscles = useMemo(() => workedMuscles(work).map((w) => muscleLabel[w.muscle]), [work]);
  const stand = useMemo(() => standOf(work, past), [work]);
  const facing = useMemo(() => ({ radians: stand.facing }), [stand]);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const { total, counted, gain, facts } = cameTo(data, unit);

  return (
    <>
      <Top number={summary.number} at={summary.started_at} />
      <CameTo
        name={summary.name}
        named={summary.name}
        under={
          <Text maxFontSizeMultiplier={HEADING_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
            {muscles.slice(0, NAMED).join(' · ')}
          </Text>
        }
        shown={total}
        readings={[total]}
        counted={counted}
        gain={gain}
        facts={facts}
        stand={stand}
        facing={facing}
        arrives
        trained="Sets per Muscle"
        onBody={() => {
          Haptics.selectionAsync();
          router.push({ pathname: '/workout-body', params: { id, ...ofClient(db) } });
        }}>
        {summary.strongest && (
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, words.strong, styles.strongest, { color: paper.ink }]}>
            {`Your strongest ${summary.name} yet`}
          </Text>
        )}
      </CameTo>

      <AiReviewEntry workoutId={id} heart={heart !== null} style={styles.review} />

      <Section wide title="This Week" detail={`${trained.count} ${trained.unit}`} style={styles.week}>
        <WeekDays today={day} week={days} />
      </Section>

      <BestSets summary={summary} recap={recap} unit={unit} />

      {recap.trend.length > 1 && (
        <Section wide title={`Last ${recap.trend.length} ${summary.name}`}>
          <Trend recap={recap} unit={unit} />
        </Section>
      )}

      {heart && <HeartRate heart={heart} from={summary.started_at} to={summary.ended_at} />}
    </>
  );
}

function Foot({ id, onDone }: { id: string; onDone: () => void }) {
  const db = useDb();
  return (
    <>
      <NextUp />
      <View style={styles.buttons}>
        <RoundButton
          icon={{ ios: 'square.and.arrow.up', android: 'share' }}
          label="Share"
          onPress={() => {
            Haptics.selectionAsync();
            router.push({ pathname: '/workout-share', params: { id, ...ofClient(db) } });
          }}
        />
        <Glides as="go" style={styles.done}>
          <GoButton kind="done" title="Done" onPress={onDone} />
        </Glides>
      </View>
    </>
  );
}

/** Tomorrow in a line. Its room is kept until it's known, and given up when there's nothing next. */
function NextUp() {
  const paper = usePaper();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const pick = useUpNext(now, today);
  if (pick === null) return null;
  const name = pick?.template?.name ?? pick?.plan?.name;
  return (
    <View pointerEvents="none" style={styles.next}>
      {name && (
        <Animated.Text
          entering={fadeIn(200)}
          numberOfLines={1}
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[words.text, { color: paper.dim }]}>
          {nextLine(name, pick?.daysAway, today)}
        </Animated.Text>
      )}
    </View>
  );
}

/** The same workout's last times as bars, this one lit. */
function Trend({ recap: { trend, measure }, unit }: { recap: WorkoutRecap; unit: Unit }) {
  const c = useColors();
  const paper = usePaper();
  const most = Math.max(...trend.map((t) => t.value));
  const said = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const last = trend.length - 1;
  return (
    <View accessible accessibilityLabel={trend.map((t) => `${said(t.at)}, ${workText(t.value, measure, unit)}`).join('. ')}>
      <View style={styles.bars}>
        {trend.map((t, i) => (
          <View
            key={t.id}
            style={[
              styles.bar,
              { height: Math.max(4, (t.value / most) * BARS) },
              i === last
                ? {
                    experimental_backgroundImage: `linear-gradient(${c.accentPale}, ${c.accent})`,
                    boxShadow: paper.dark ? `0 0 16px ${c.accent}66` : undefined,
                  }
                : { backgroundColor: paper.off },
            ]}
          />
        ))}
      </View>
      <View style={styles.ends}>
        <Text style={[words.text, { color: paper.dim }]}>{workText(trend[0].value, measure, unit)}</Text>
        <Text style={[words.text, words.strong, { color: paper.ink }]}>{workText(trend[last].value, measure, unit)}</Text>
      </View>
    </View>
  );
}

const BARS = 124;

const styles = StyleSheet.create({
  strongest: { marginTop: 18, paddingHorizontal: EDGE },
  review: { marginTop: 36, marginHorizontal: EDGE },
  week: { marginTop: 46 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, height: BARS },
  bar: { flex: 1, borderRadius: 5, borderCurve: 'continuous' },
  ends: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  next: { minHeight: 24, marginBottom: 14, alignItems: 'center' },
  buttons: { flexDirection: 'row', gap: 12 },
  done: { flex: 1 },
});
