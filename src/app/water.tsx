import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { LayoutAnimationConfig, LinearTransition, useDerivedValue } from 'react-native-reanimated';

import { waterGoalChoices, waterGoalTitle } from '@/components/goal-rows';
import { roll, useStep, useTurned, type Steps } from '@/components/onboarding/turn';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BarRest } from '@/components/page/bar-rest';
import { Page, PageScroll, useHint } from '@/components/page/page';
import { UndoOver } from '@/components/page/parts';
import { Bottle, bottlePictures } from '@/components/stage/bottle';
import { useCount, useGoal } from '@/components/stage/count';
import { Changes, DayStage, Logged, useGoes } from '@/components/stage/day-stage';
import { LastDays, LastWeek, Log, LogRow } from '@/components/stage/days';
import { unpackAll } from '@/components/stage/pictures';
import { Section } from '@/components/tabs/parts';
import { logDrink } from '@/components/water-log';
import type { Settings } from '@/db/settings';
import type { Water } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { deleteWater, lastWater, listWater, restoreWater, waterByDay } from '@/db/water';
import { formatDay, startOfDay } from '@/lib/days';
import { DIALS, snapped } from '@/lib/onboarding/plinth';
import { grouped, groupingOf } from '@/lib/stage/grouped';
import { clearUndo, offerUndo } from '@/lib/undo';
import { fromDisplayWater, glassMl, toDisplayWater, waterUnit } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/** What the dial turns by, and what − and + go on to the next of. */
const by = { ml: { turn: 10, press: 50 }, 'fl oz': { turn: 1, press: 2 } };

const timeOf = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * The day's water: a bottle as full as the day has got, and a dial for the next drink. With `day` it's one before
 * today, opened from Last 30 Days to put that right.
 */
export default function WaterScreen() {
  const params = useLocalSearchParams<{ day?: string }>();
  const today = startOfDay(useNow(true, 60_000));
  const day = Math.min(startOfDay(Number(params.day) || today), today);
  const settings = useSettings();
  const drinks = useQuery((db) => listWater(db, day), [day], { tables: ['water'] });
  const month = useQuery((db) => waterByDay(db, today, 30), [today], { tables: ['water'] });
  const last = useQuery(lastWater, [], { tables: ['water'] });
  // An offer to undo belongs to the page it was made on.
  useEffect(() => clearUndo, []);

  const title = day === today ? 'Water' : formatDay(day, today);
  if (!settings || !drinks || !month || last === undefined) return <Page title={title} titled leave="down" />;
  return (
    <Day
      key={`${day} ${settings.unit}`}
      title={title}
      settings={settings}
      drinks={drinks}
      month={month}
      last={last}
      day={day}
      today={today}
    />
  );
}

type Props = {
  title: string;
  settings: Settings;
  /** The day's, latest first. */
  drinks: Water[];
  month: { day: number; ml: number }[];
  /** How much the latest was, for the dial to start on. */
  last: number | null;
  day: number;
  today: number;
};

function Day({ title, settings, drinks, month, last, day, today }: Props) {
  const db = useSQLiteContext();
  const { dark } = usePaper();
  const hint = useHint();
  const past = day !== today;
  const { unit, water_goal_ml: goal } = settings;
  const water = waterUnit(unit);
  const format = (ml: number) => toDisplayWater(ml, unit).toLocaleString();
  const say = (ml: number) => `${format(ml)} ${water}`;

  const dial = DIALS[water];
  const steps: Steps = { step: by[water].turn, least: dial.least, most: dial.most };
  const [start] = useState(() => snapped(toDisplayWater(last ?? glassMl(unit), unit), steps.step, steps));
  const next = useTurned(start);
  const amount = useStep(next, start);
  /** On to the next round one, whatever it was turned to. */
  const press = (way: 1 | -1) => {
    const each = by[water].press;
    const now = next.on.get() / each;
    const to = (way > 0 ? Math.floor(now) + 1 : Math.ceil(now) - 1) * each;
    roll(next, Math.min(steps.most, Math.max(steps.least, to)), way);
  };

  const total = drinks.reduce((sum, { ml }) => sum + ml, 0);
  const reached = total >= goal;
  const shown = useCount(total, goal);
  const top = useGoal(goal);
  const level = useDerivedValue(() => Math.min(1, shown.get() / top.get()));
  const [grouping] = useState(() => groupingOf());
  const figures = (ml: number) => grouped(toDisplayWater(ml, unit), grouping);
  const text = useDerivedValue(() => grouped(toDisplayWater(shown.get(), unit), grouping));
  const ends = figures(total);
  const to = useDerivedValue(() => ends);
  const whole = figures(goal);

  /** What was just logged, while it can be taken back. */
  const [note, setNote] = useState<{ id: string; what: string } | null>(null);
  useGoes(note, () => setNote(null));
  const [poured, setPoured] = useState(0);

  const log = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const what = next.on.get();
    const ml = fromDisplayWater(what, unit);
    const id = await logDrink(db, ml, past ? day : undefined);
    setPoured((n) => n + 1);
    setNote({ id, what: `${what.toLocaleString()} ${water}` });
    AccessibilityInfo.announceForAccessibility(`${format(total + ml)} of ${say(goal)}`);
  };
  const take = async (id: string) => {
    if (note?.id === id) setNote(null);
    await deleteWater(db, id);
    scheduleWaterReminders(db);
  };
  const remove = async (id: string) => {
    await take(id);
    offerUndo(async () => {
      await restoreWater(db, id);
      scheduleWaterReminders(db);
    });
  };
  const undo = () => {
    if (!note) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    take(note.id);
  };

  const days = month.map(({ day, ml }) => ({ day, value: ml }));
  const goalText = waterGoalTitle(settings);
  const rows = drinks.map(({ id, logged_at, ml }) => (
    <LogRow key={id} when={timeOf(logged_at)} what={say(ml)} onDelete={() => remove(id)} />
  ));
  return (
    <Page
      title={title}
      titled
      leave="down"
      actions={<BarRest />}
      foot={<GoButton kind="log" title={`Log ${amount.toLocaleString()} ${water}`} hushed={reached} onPress={log} />}
      keys={<UndoOver />}>
      <PageScroll ref={hint} from="top">
        <DayStage
          of={note ? note.id : String(reached)}
          info={
            note ? (
              <Logged what={note.what} onUndo={undo} />
            ) : (
              <Changes
                title={reached ? `${goalText} reached` : `of ${goalText}`}
                label={`${format(total)} of ${goalText}, Water Goal`}
                done={reached}
                choices={waterGoalChoices(db, settings)}
              />
            )
          }
          dial={{
            turned: next,
            dial,
            steps,
            label: 'Water to Log',
            value: `${amount.toLocaleString()} ${water}`,
            onStep: press,
          }}
          load={() => unpackAll(dark, bottlePictures)}>
          {(fit) => (
            <Bottle
              fit={fit}
              dark={dark}
              text={text}
              to={to}
              longest={ends.length > whole.length ? ends : whole}
              turned={next.at}
              dial={dial}
              level={level}
              poured={poured}
            />
          )}
        </DayStage>

        {/* There with the drinks already, so only one logged later fades in. */}
        <LayoutAnimationConfig skipEntering>
          {rows.length > 0 && (
            <Section wide title={past ? 'Drinks' : 'Today'} style={first}>
              <Log>{rows}</Log>
            </Section>
          )}
        </LayoutAnimationConfig>
        {!past && (
          <Animated.View layout={LinearTransition.duration(200)}>
            <LastWeek days={days.slice(-7)} goal={goal} format={format} unit={water} />
            <LastDays
              days={days}
              goal={goal}
              format={format}
              unit={water}
              onOpen={(opened) => router.push({ pathname: '/water', params: { day: String(opened) } })}
            />
          </Animated.View>
        )}
      </PageScroll>
    </Page>
  );
}

/** What's first under the stage is nearer to it. */
const first = { marginTop: 34 };
