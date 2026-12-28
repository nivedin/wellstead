import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions, type View } from 'react-native';
import { LayoutAnimationConfig, useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { unpackAll } from '@/components/onboarding/pictures';
import { Plinth, plinthPictures } from '@/components/onboarding/plinth';
import { put, useStep, useTurned, type Steps } from '@/components/onboarding/turn';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BarRest } from '@/components/page/bar-rest';
import { Page, PageScroll, useHint, usePage } from '@/components/page/page';
import { UndoOver } from '@/components/page/parts';
import { Changes, DayStage, Logged, useGoes } from '@/components/stage/day-stage';
import { Log, LogRow, useGrowing } from '@/components/stage/days';
import { EDGE, Section } from '@/components/tabs/parts';
import { Thread } from '@/components/tabs/thread';
import { startingKg, weightRange } from '@/components/weight-log';
import { useAccent } from '@/constants/theme';
import { deleteBodyWeight, listBodyWeight, logBodyWeight, restoreBodyWeight } from '@/db/body-weight';
import type { BodyWeight, Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { addDays, formatDay, recentDay, sameTimeOn, startOfDay } from '@/lib/days';
import { DIALS, said, snapped } from '@/lib/onboarding/plinth';
import { clearUndo, offerUndo } from '@/lib/undo';
import { formatWeight, fromDisplayWeight, toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { changeOver, changeWindow, formatWeightChange, weightChange } from '@/lib/weight-change';

/** How far back a weight can be logged. */
const DAYS = 14;
/** What the change is over. */
const OVER = 30;

/** How far back the line and the list go: `days` counts today, and All has none. */
const ranges: { title: string; days?: number }[] = [
  { title: 'Last 90 Days', days: 90 },
  { title: 'Last Year', days: 365 },
  { title: 'All' },
];

/** This time of day, on a day it's logged for. */
const nowOn = (day: number) => sameTimeOn(day, Date.now());

/** Under 2% apart is drawn as a small change. */
const LEAST = 0.02;

/** Someone on the scales, whose dial is what's logged, and what they've weighed before. */
export default function WeightScreen() {
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const entries = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  // An offer to undo belongs to the page it was made on.
  useEffect(() => clearUndo, []);
  if (!settings || !entries) return <Page title="Body Weight" titled leave="down" />;
  return <Scales key={settings.unit} entries={entries} unit={settings.unit} today={today} />;
}

/** `entries` are newest first. */
type Props = { entries: BodyWeight[]; unit: Unit; today: number };

function Scales({ entries, unit, today }: Props) {
  const db = useSQLiteContext();
  const { dark } = usePaper();
  const accent = useAccent();
  const steps: Steps = { step: 0.1, least: weightRange[unit].from, most: weightRange[unit].to };
  const read = (kg: number) => snapped(toDisplayWeight(kg, unit), steps.step, steps);
  const [start] = useState(() => read(entries[0]?.kg ?? startingKg));
  const scale = useTurned(start);
  const weight = useStep(scale, start);
  const dial = { ...DIALS.weight, least: steps.least, most: steps.most };
  const text = useDerivedValue(() => said(scale.on.get(), 'tenths'));
  const unlit = useSharedValue(0);
  const tall = useSharedValue(178);
  const [touched, setTouched] = useState(false);
  /** A day before today that it's for. */
  const [picked, setPicked] = useState<number | null>(null);
  const day = picked ?? today;
  const had = entries.find(({ logged_at }) => startOfDay(logged_at) === day);
  const known = entries.length > 0 || touched;

  /** What was just logged, and what that day had before, while it can be taken back. */
  const [note, setNote] = useState<{ id: string; what: string; before?: BodyWeight } | null>(null);
  useGoes(note, () => setNote(null));

  const say = (value: number) => `${said(value, 'tenths')} ${unit}`;
  const log = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const value = scale.on.get();
    const id = await logBodyWeight(db, fromDisplayWeight(value, unit), nowOn(day));
    setTouched(true);
    setNote({ id, what: say(value), before: had });
    AccessibilityInfo.announceForAccessibility(`Logged ${say(value)}`);
  };
  const undo = async () => {
    if (!note) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNote(null);
    if (note.before) await logBodyWeight(db, note.before.kg, note.before.logged_at);
    else await deleteBodyWeight(db, note.id);
  };
  const remove = async (id: string) => {
    if (note?.id === id) setNote(null);
    await deleteBodyWeight(db, id);
    offerUndo(() => restoreBodyWeight(db, id));
  };
  /** The dial goes to what that day has, unless it's been turned to something for it. */
  const pick = (to: number) => {
    setPicked(to === today ? null : to);
    const its = entries.find(({ logged_at }) => startOfDay(logged_at) === to);
    if (its && !touched) put(scale, read(its.kg));
  };

  return (
    <Page
      title="Body Weight"
      titled
      leave="down"
      actions={<BarRest />}
      foot={
        <GoButton
          kind="log"
          title={`Log ${say(weight)}`}
          hushed={!known || (had !== undefined && read(had.kg) === weight)}
          onPress={log}
        />
      }
      keys={<UndoOver />}>
      <Weighed entries={entries} unit={unit} today={today} onRemove={remove}>
        <DayStage
          of={note ? note.id : 'day'}
          info={
            note ? (
              <Logged what={note.what} onUndo={undo} />
            ) : (
              <Changes
                title={recentDay(day, today)}
                label={`Date, ${recentDay(day, today)}`}
                choices={Array.from({ length: DAYS }, (_, i) => addDays(today, -i)).map((each) => ({
                  title: recentDay(each, today),
                  selected: each === day,
                  onPress: () => pick(each),
                }))}
              />
            )
          }
          dial={{
            turned: scale,
            dial,
            steps,
            label: 'Body Weight',
            value: say(weight),
            onTouch: () => setTouched(true),
          }}
          load={() => unpackAll(dark, plinthPictures)}>
          {(fit) => (
            <Plinth
              fit={fit}
              dark={dark}
              accent={accent}
              text={text}
              word={unit}
              by={scale.by}
              known={known}
              foot={292}
              most={200}
              turned={scale.at}
              dial={dial}
              dialSays="whole"
              level={unlit}
              edge={unlit}
              cm={tall}
            />
          )}
        </DayStage>
      </Weighed>
    </Page>
  );
}

type WeighedProps = Props & {
  onRemove: (id: string) => void;
  /** What's over it all. */
  children: ReactNode;
};

/** Every day it was logged, under the line they make. A finger along that reads each. */
function Weighed({ entries, unit, today, onRemove, children }: WeighedProps) {
  const { width } = useWindowDimensions();
  const { openMenu } = usePage();
  const hint = useHint();
  const heading = useRef<ComponentRef<typeof View>>(null);
  const from = ({ days }: (typeof ranges)[number]) => (days ? addDays(today, 1 - days) : 0);
  const [range, setRange] = useState(() => ranges.find((each) => (entries[0]?.logged_at ?? today) >= from(each))!);
  const since = from(range);
  const within = useMemo(() => entries.filter(({ logged_at }) => logged_at >= since), [entries, since]);
  const points = useMemo(
    () => within.toReversed().map(({ logged_at, kg }) => ({ at: logged_at, value: kg })),
    [within],
  );
  const [at, setAt] = useState<number | null>(null);
  const { shown, onContentSizeChange } = useGrowing(within.length);

  const change = weightChange(entries, OVER);
  const one = at === null ? undefined : points[at];
  const weighed = (kg: number) => `${formatWeight(kg, unit)} ${unit}`;
  const detail = one
    ? `${formatDay(one.at, today)} · ${weighed(one.value)}`
    : change === null
      ? undefined
      : `${formatWeightChange(change, unit)} ${changeOver(changeWindow(entries, OVER), OVER, today)}`;
  return (
    <PageScroll ref={hint} from="top" onContentSizeChange={onContentSizeChange}>
      {children}
      {entries.length > 0 && (
        <Section
          wide
          title={range.title}
          detail={detail}
          chooses={heading}
          onPress={() =>
            openMenu(
              ranges.map((each) => ({ title: each.title, selected: each === range, onPress: () => setRange(each) })),
              heading,
              'left',
            )
          }
          style={styles.first}>
          {points.length > 1 && (
            <Thread
              of={range.title}
              points={points}
              width={width - 2 * EDGE}
              height={150}
              least={LEAST}
              from={formatWeight(points[0].value, unit)}
              read={one ? at : null}
              onRead={setAt}
              label="Body Weight"
              say={(i) => `${formatDay(points[i].at, today)}, ${weighed(points[i].value)}`}
              style={styles.line}
            />
          )}
          {/* There with the range's days already, so only one logged later fades in. */}
          <LayoutAnimationConfig key={range.title} skipEntering>
            <Log>
              {within.slice(0, shown).map(({ id, logged_at, kg }) => (
                <LogRow key={id} when={recentDay(logged_at, today)} what={weighed(kg)} onDelete={() => onRemove(id)} />
              ))}
            </Log>
          </LayoutAnimationConfig>
        </Section>
      )}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  // What's first under the stage is nearer to it.
  first: { marginTop: 34 },
  line: { marginBottom: 26 },
});
