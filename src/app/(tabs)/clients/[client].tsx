import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAddWorkouts } from '@/components/clients/add-workouts';
import { useToNames } from '@/components/clients/carry';
import { ClientHeading } from '@/components/clients/heading';
import { Lifts, Sets, Workouts } from '@/components/clients/sections';
import { useConfirm } from '@/components/confirm';
import { Glides } from '@/components/glide/glide';
import { startButton, useToWorkout } from '@/components/glide/to-workout';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { More, Page, usePage, usePageScroll } from '@/components/page/page';
import { WorkoutRow } from '@/components/page/workout-row';
import { Facts } from '@/components/past/came-to';
import { HistoryMonth, HistoryTitle } from '@/components/tabs/history';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { Resume } from '@/components/tabs/workout-top';
import { useTemplateSheet } from '@/components/template-sheet';
import { getClient, removeClient } from '@/db/clients';
import { listLifts } from '@/db/lifts';
import { getMuscleLog } from '@/db/recommend';
import { lastDoneByTemplate, listTemplates, type TemplateSummary } from '@/db/templates';
import type { Unit } from '@/db/types';
import { useDb, useOwnDb } from '@/db/use-db';
import { templateTables, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, startWorkout } from '@/db/workouts';
import { addDays, recentDay, startOfDay } from '@/lib/days';
import { muscleProgress } from '@/lib/muscle-progress';
import { nextInTurn } from '@/lib/next-template';
import { openWorkout } from '@/lib/open-workout';
import { useShownWorkout } from '@/lib/starting';
import { historyItems, type HistoryItem } from '@/lib/tabs/history';
import { useBegin } from '@/lib/use-begin';
import { useLeave } from '@/lib/use-leave';
import { useNow } from '@/lib/use-now';

/** How far back their lifts go, in weeks, and how many of them are there at most. */
const WEEKS = 4;
const LIFTS = 6;
const DAY = 24 * 60 * 60 * 1000;

/** A client: the workout they have next, all there are for them, how they're getting on, and what they've done. */
export default function ClientPage() {
  const { client: id } = useLocalSearchParams<{ client: string }>();
  const own = useOwnDb();
  const db = useDb();
  const focused = useIsFocused();
  const now = useNow(focused, 60_000);
  const today = startOfDay(now);
  // Behind their workout in progress, all of this would be read again at every set checked.
  const seen = { tables: workoutTables, paused: !focused };
  const settings = useSettings();
  const active = useShownWorkout();
  const client = useQuery((db) => getClient(db, id), [id], { tables: ['client'], own: true });
  const templates = useQuery(listTemplates, [], { tables: templateTables });
  const lastDone = useQuery(lastDoneByTemplate, [], { tables: ['workout', 'template'], paused: !focused });
  const history = useQuery(listHistory, [], seen);
  const lifts = useQuery((db) => listLifts(db, addDays(today, 1 - 7 * WEEKS), addDays(today, -6), LIFTS), [today], seen);
  const log = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today], seen);
  const goal = settings?.training_goal;
  const muscles = useMemo(() => (log && goal ? muscleProgress(log, goal, now) : undefined), [log, goal, now]);

  const paper = usePaper();
  const begin = useBegin();
  const toWorkout = useToWorkout();
  const toNames = useToNames();
  const who = client ? toNames(client) : {};
  const start = (template?: TemplateSummary) =>
    begin((db) => startWorkout(db, template?.id ?? null), {
      ...(template ? toWorkout.starts(template.name) : toWorkout.empties()),
      ...who,
    });
  const [openTemplate, templateSheet] = useTemplateSheet(undefined, who);
  const [addWorkouts, addSheet] = useAddWorkouts(templates);
  const [confirm, confirmSheet] = useConfirm();
  useLeave(client === null);

  if (!client || !settings || !templates || !lastDone || !history || !lifts || !muscles || active === undefined) {
    return <Page tabbed title={client?.name ?? ''} />;
  }

  const remove = async () => {
    const count = history.length + (active ? 1 : 0);
    const all = count === 0 ? '' : ` and ${count} ${count === 1 ? 'workout' : 'workouts'}`;
    if (await confirm({ title: `Remove ${client.name}${all}?`, action: 'Remove', slide: count > 0 })) await removeClient(own, id);
  };
  const next = nextInTurn(templates, lastDone);
  const last = history.at(0);
  const bests = history.reduce((sum, w) => sum + w.record_count, 0);
  // The workout's own notes come with it: what's said here is what was written of how it went.
  const note = last && last.notes !== templates.find((t) => t.id === last.template_id)?.notes ? last.notes : '';

  return (
    <Page
      tabbed
      title={client.name}
      actions={
        <More
          actions={[
            next !== undefined &&
              !active && { title: 'Start Empty Workout', icon: { ios: 'plus', android: 'add' }, onPress: () => start() },
            {
              title: 'Rename',
              icon: { ios: 'pencil', android: 'edit' },
              onPress: () => router.push({ pathname: '/client', params: { id } }),
            },
            { title: 'Remove', icon: { ios: 'trash', android: 'delete' }, destructive: true, onPress: remove },
          ]}
        />
      }
      foot={
        <View style={styles.foot}>
          {active ? (
            <Resume
              workout={active}
              counts={focused}
              onPress={() => openWorkout(db, { ...toWorkout.resumes({ name: active.name, startedAt: active.started_at }), ...who })}
            />
          ) : (
            <Glides as="go" style={styles.go}>
              <GoButton {...startButton(next?.name ?? 'Workout')} onPress={() => start(next)} />
            </Glides>
          )}
        </View>
      }>
      <Rows items={historyItems(history, now)} unit={settings.unit}>
        <ClientHeading client={client} lit={!!active}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
            {last ? `${last.name} · ${recentDay(last.started_at, today)}` : 'No workouts yet'}
          </Text>
        </ClientHeading>
        {note !== '' && <Text style={[words.text, styles.note, { color: paper.ink }]}>{note}</Text>}
        <View style={styles.facts}>
          <Facts
            facts={[
              { figure: String(history.length), what: history.length === 1 ? 'workout' : 'workouts' },
              { figure: String(history.filter((w) => w.started_at > now - 7 * DAY).length), what: 'this week' },
              { figure: String(bests), what: bests === 1 ? 'new best' : 'new bests' },
            ]}
          />
        </View>
        <Workouts templates={templates} lastDone={lastDone} today={today} onOpen={openTemplate} onAdd={addWorkouts} />
        <Lifts lifts={lifts} unit={settings.unit} weeks={WEEKS} />
        <Sets muscles={muscles} />
      </Rows>
      {templateSheet}
      {addSheet}
      {confirmSheet}
    </Page>
  );
}

const keyOf = (item: HistoryItem) => (item.type === 'workout' ? item.workout.id : item.type === 'month' ? item.key : item.type);

/** All of the page, one thing under another, and then every workout by month. */
function Rows({ items, unit, children }: { items: HistoryItem[]; unit: Unit; children: ReactNode }) {
  const { heading, end } = usePage();
  const onScroll = usePageScroll();
  return (
    <Animated.FlatList
      data={items}
      keyExtractor={keyOf}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: heading, paddingBottom: end }}
      ListHeaderComponent={<>{children}</>}
      renderItem={({ item }) => {
        if (item.type === 'title') return <HistoryTitle />;
        if (item.type === 'month') return <HistoryMonth title={item.title} count={item.count} first={item.first} />;
        return (
          <View style={styles.row}>
            <WorkoutRow workout={item.workout} unit={unit} />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 18, paddingHorizontal: EDGE },
  facts: { marginTop: 32 },
  row: { paddingHorizontal: EDGE },
  foot: { flexDirection: 'row' },
  go: { flex: 1 },
});
