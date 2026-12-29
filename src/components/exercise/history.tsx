import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { DayRow } from '@/components/page/day-row';
import { Fact, Quiet } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, PR, Section, words } from '@/components/tabs/parts';
import type { ExerciseKind, Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { formatDay, otherYear } from '@/lib/days';
import { setRuns, setsLine, type AllTime, type StatSession } from '@/lib/exercise-stats';
import { ofClient } from '@/lib/of-client';
import { useSheetParams } from '@/lib/sheet-route';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

export const shortDay = (ms: number) => formatDay(ms, Date.now());

/** How many workouts the page shows before the way to all of them. */
const SHOWN = 4;
export const ALL = 'All Sessions';
type RowProps = { session: StatSession; kind: ExerciseKind; unit: Unit; record: boolean };

/** What was done of it in a workout, by its day. It opens the workout. */
export function SessionRow({ session, kind, unit, record }: RowProps) {
  const runs = setRuns(session.sets, kind, unit);
  return (
    <DayRow
      at={session.at}
      under="month"
      label={`${shortDay(session.at)}, ${session.workout_name}, ${setsLine(session.sets, kind, unit)}${record ? ', Record' : ''}`}
      title={runs.map((run, i) => {
        // Its unit is said once, and each run breaks onto a line of its own whole.
        const unitOf = i === 0 ? run.unit : run.unit.replace(`${unit} `, '');
        return (
          <Text key={i}>
            {i > 0 && <Quiet> · </Quiet>}
            {run.before}
            {run.unit !== '' && <Quiet>{`\u00A0${unitOf.replace(' ', '\u00A0')}${run.after ? '\u00A0' : ''}`}</Quiet>}
            {run.after}
          </Text>
        );
      })}
      detail={[session.workout_name, otherYear(session.at)].filter(Boolean).join(' · ')}
      workout={{ id: session.workout_id, name: session.workout_name, in: 'detail' }}>
      {record && <PR />}
    </DayRow>
  );
}

type HistoryProps = {
  exerciseId: string;
  /** Newest first. */
  sessions: StatSession[];
  /** The workouts that beat every one before. */
  records: Set<string>;
  kind: ExerciseKind;
  unit: Unit;
};

/** The last few workouts with it, then the way to every one. */
export function History({ exerciseId, sessions, records, kind, unit }: HistoryProps) {
  const db = useDb();
  const paper = usePaper();
  const sheet = useSheetParams();
  const all = useRowTo(`sessions ${exerciseId}`);
  return (
    <Section wide title="History">
      <View style={styles.rows}>
        {sessions.slice(0, SHOWN).map((s) => (
          <SessionRow key={s.workout_id} session={s} kind={kind} unit={unit} record={records.has(s.workout_id)} />
        ))}
      </View>
      {sessions.length > SHOWN && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${ALL}, ${sessions.length}`}
          onPress={() => all.open({ pathname: '/exercise-sessions/[id]', params: { id: exerciseId, ...sheet, ...ofClient(db) } }, ALL)}
          style={({ pressed }) => [styles.all, pressed && styles.pressed]}>
          <Glides as={all.as}>
            <Text style={[words.text, words.strong, { color: paper.ink }]}>{ALL}</Text>
          </Glides>
          <Text style={[words.text, styles.many, { color: paper.dim }]}>{sessions.length}</Text>
          <Icon ios="chevron.right" android="chevron_right" size={15} weight="semibold" color={paper.faint} />
        </Pressable>
      )}
    </Section>
  );
}

/** All that's been done of it since the first time, three to a row. */
export function Ever({ totals, kind, unit }: { totals: AllTime; kind: ExerciseKind; unit: Unit }) {
  const paper = usePaper();
  const { sessions, sets, reps, seconds, volume, first, perWeek } = totals;
  const facts: { figure: string; unit?: string; what: string }[] = [
    { figure: sessions.toLocaleString(), what: sessions === 1 ? 'session' : 'sessions' },
    { figure: sets.toLocaleString(), what: sets === 1 ? 'set' : 'sets' },
    kind === 'duration'
      ? { figure: formatHoursMinutes(seconds), what: 'time' }
      : { figure: reps.toLocaleString(), what: reps === 1 ? 'rep' : 'reps' },
    ...(kind === 'weight_reps'
      ? [{ figure: Math.round(toDisplayWeight(volume, unit)).toLocaleString(), unit, what: 'volume' }]
      : []),
    {
      figure: new Date(first).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      what: ['first', otherYear(first)].filter(Boolean).join(', '),
    },
    { figure: (Math.round(perWeek * 10) / 10).toFixed(1), what: 'a week' },
  ];
  return (
    <Section wide title="All Time">
      <View style={styles.facts}>
        {facts.map(({ figure, unit: its, what }) => (
          <View
            key={what}
            accessible
            accessibilityLabel={`${figure}${its ? ` ${its}` : ''} ${what}`}
            style={styles.fact}>
            <Fact size="small">
              {figure}
              {its && <Quiet small>{` ${its}`}</Quiet>}
            </Fact>
            <Text maxFontSizeMultiplier={HEADING_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
              {what}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  rows: { marginTop: -10 },
  pressed: { opacity: 0.55 },
  all: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 6 },
  many: { marginLeft: 'auto' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 26, marginRight: -EDGE + 6 },
  fact: { width: '33.33%', paddingRight: 14 },
});
