import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';

import { stepGoalChoices } from '@/components/goal-rows';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BarRest } from '@/components/page/bar-rest';
import { Page, PageScroll, usePage } from '@/components/page/page';
import { useCount } from '@/components/stage/count';
import { Changes, DayStage } from '@/components/stage/day-stage';
import { LastDays, LastWeek } from '@/components/stage/days';
import { unpackAll } from '@/components/stage/pictures';
import { Stairs, stairsPicture } from '@/components/stage/stairs';
import { useAccent } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import { useSettings } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { grouped, groupingOf } from '@/lib/stage/grouped';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';

const format = (steps: number) => Math.round(steps).toLocaleString();

/** The day's steps: someone as far up the stairs as the day has got, and the days before it. */
export default function StepsScreen() {
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const steps = useSteps(today, 30);
  // Turned off here, or the system says they aren't connected.
  const connect =
    steps.access === 'disconnected' ||
    steps.access === 'install' ||
    (steps.access === undefined && settings?.health_connected === false);
  return (
    <Page
      title="Steps"
      titled
      leave="down"
      actions={connect && <BarRest />}
      foot={connect && <GoButton kind="connect" title={`Connect ${stepsSource}`} onPress={steps.connect} />}>
      {settings && steps.access !== null && <Walked settings={settings} steps={steps} connect={connect} />}
    </Page>
  );
}

/** The page waits so long for the steps before it opens without them: they can be refused for a while. */
const WAITS = 700;
/** Where what's under the stairs starts. */
const FOOT = 636;

type Props = { settings: Settings; steps: ReturnType<typeof useSteps>; connect: boolean };

function Walked({ settings, steps, connect }: Props) {
  const db = useSQLiteContext();
  const { dark, dim } = usePaper();
  const accent = useAccent();
  const { bar } = usePage();
  const goal = settings.step_goal;
  const days = connect ? undefined : steps.days;
  const count = days && Math.round(days[days.length - 1].value);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setLate(true), WAITS);
    return () => clearTimeout(wait);
  }, []);

  const [grouping] = useState(() => groupingOf());
  const known = count !== undefined;
  const shown = useCount(count ?? 0);
  const text = useDerivedValue(() => (known ? grouped(shown.get(), grouping) : ''));
  const share = (count ?? 0) / goal;
  const goalText = goal.toLocaleString();
  const reached = share >= 1;
  return (
    <PageScroll
      from="top"
      refreshControl={
        <RefreshControl
          enabled={!connect}
          refreshing={steps.refreshing}
          onRefresh={steps.refresh}
          progressViewOffset={bar}
          tintColor={dim}
        />
      }>
      <DayStage
        of={String(reached)}
        info={
          !connect && (
            <Changes
              title={reached ? `${goalText} reached` : `of ${goalText}`}
              label={`${known ? `${format(count)} of ` : ''}${goalText} steps, Step Goal`}
              done={reached}
              choices={stepGoalChoices(db, settings)}
            />
          )
        }
        foot={FOOT}
        ready={known || connect || late}
        load={() => unpackAll(dark, [stairsPicture(share)])}>
        {(fit) => (
          <Stairs
            fit={fit}
            dark={dark}
            accent={accent}
            text={text}
            to={known ? grouped(count, grouping) : ''}
            share={share}
          />
        )}
      </DayStage>
      {days && (
        <>
          <LastWeek days={days.slice(-7)} goal={goal} format={format} />
          <LastDays days={days} goal={goal} format={format} />
        </>
      )}
    </PageScroll>
  );
}
