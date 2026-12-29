import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import type { Lift } from '@/db/lifts';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { formatDay } from '@/lib/days';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { ofClient } from '@/lib/of-client';
import { formatSetWithUnit } from '@/lib/set-format';
import { toDisplayWeight } from '@/lib/units';

import { HEADING_SCALE, PR, words } from './parts';
import { PrintView, usePrintLook } from './print';
import { wantStill, type Print } from './prints';
import { Thread } from './thread';

/** The lifter, on a page 390 wide: how large, how far past the words' right edge, and how far down. */
const LIFTER = { width: 244, right: -22, top: 38 };
/** The names have this much of the page's width beside them. */
const BESIDE = 0.54;
/** A lift under 5.5% apart is drawn as a small change. */
const LEAST = 0.055;

/** An estimate is no finer than the whole kilogram or pound. */
const whole = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit));
const printOf = ({ name, muscle }: Lift): Print => ({ of: 'lifter', name, muscle, large: true });

type Props = { lifts: Lift[]; unit: Unit; today: number; width: number };

/** Every lift by name beside one lifter, who does the chosen one, over the days it took. The chosen one, tapped again, opens its exercise. */
export function Lifts({ lifts, unit: own, today, width }: Props) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const look = usePrintLook();
  const [chosen, setChosen] = useState(lifts[0].exercise_id);
  const [read, setRead] = useState<number | null>(null);
  // Only the chosen one opens its page.
  const { as, open } = useRowTo('chosen lift');
  const lift = lifts.find((l) => l.exercise_id === chosen) ?? lifts[0];
  const short = lifts.map((l) => withoutEquipment(l.name));
  // Two lifts of one name, like a barbell and a dumbbell bench, keep their equipment.
  const names = lifts.map((l, i) => (short.filter((name) => name === short[i]).length > 1 ? l.name : short[i]));
  const name = names[lifts.indexOf(lift)];

  // The others' lifters are ready by the time they're chosen.
  const all = JSON.stringify(lifts.map(printOf));
  const { dark, accent } = look;
  useEffect(() => {
    const back = (JSON.parse(all) as Print[]).map((print) => wantStill(print, { dark, accent }, () => {}));
    return () => back.forEach((takeBack) => takeBack());
  }, [all, dark, accent]);

  const unit = lift.unit ?? own;
  const points = useMemo(() => lift.sessions.map((s) => ({ at: s.at, value: s.e1rm })), [lift.sessions]);
  const session = read === null ? undefined : lift.sessions[read];
  const estimate = ({ e1rm }: { e1rm: number }) => `${whole(e1rm, unit)} ${unit}`;
  const setOf = (s: Lift['sessions'][number]) => `${formatDay(s.at, today)} · ${formatSetWithUnit({ ...s, seconds: null }, 'weight_reps', unit)}`;
  const gainOf = ({ sessions, unit: its }: Lift) =>
    whole(sessions[sessions.length - 1].e1rm, its ?? own) - whole(sessions[0].e1rm, its ?? own);
  const k = Math.min(1.25, (width + 40) / 390);

  const choose = (one: Lift) => {
    if (one === lift)
      return open({ pathname: '/exercise/[id]', params: { id: one.exercise_id, ...ofClient(db) } }, withoutEquipment(one.name));
    Haptics.selectionAsync();
    setRead(null);
    setChosen(one.exercise_id);
  };

  return (
    <>
      <View style={{ minHeight: LIFTER.top + LIFTER.width * k * 0.88 }}>
        <Animated.View
          key={lift.exercise_id}
          entering={fadeIn(260)}
          exiting={fadeOut(160)}
          pointerEvents="none"
          style={[styles.lifter, { top: LIFTER.top, right: LIFTER.right }]}>
          <PrintView print={printOf(lift)} width={LIFTER.width * k} />
        </Animated.View>
        {lifts.map((one, i) => {
          const is = one === lift;
          const its = one.unit ?? own;
          const now = whole(one.sessions[one.sessions.length - 1].e1rm, its);
          const gain = gainOf(one);
          const change = gain === 0 ? 'Same' : `${gain > 0 ? '+' : '−'}${Math.abs(gain)}`;
          return (
            <Pressable
              key={one.exercise_id}
              accessibilityRole="button"
              accessibilityState={{ selected: is }}
              accessibilityLabel={[names[i], `${now} ${its}`, gain === 0 ? change : `${change} ${its}`, one.newBest && 'New Best'].filter(Boolean).join(', ')}
              accessibilityHint={is ? 'Opens the exercise' : undefined}
              onPress={() => choose(one)}
              style={({ pressed }) => [styles.lift, { maxWidth: width * BESIDE }, pressed && styles.pressed]}>
              <Animated.View style={{ opacity: is ? 1 : 0.6, transitionProperty: 'opacity', transitionDuration: 250 }}>
                <View style={styles.named}>
                  <Glides as={is ? as : null} style={styles.shrink}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={HEADING_SCALE}
                      style={[words.text, styles.name, is && words.strong, { color: paper.ink }]}>
                      {names[i]}
                    </Text>
                  </Glides>
                  <View style={!is && styles.closed}>
                    <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={paper.dim} />
                  </View>
                </View>
                <View style={styles.figures}>
                  <Text maxFontSizeMultiplier={HEADING_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
                    <Text style={[styles.figure, { color: paper.ink }]}>{now}</Text> {its}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={HEADING_SCALE}
                    style={[words.text, gain > 0 ? [words.strong, { color: c.accent }] : { color: paper.dim }]}>
                    {change}
                  </Text>
                  {one.newBest && <PR />}
                </View>
              </Animated.View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.days}>
        <Animated.View key={lift.exercise_id} entering={fadeIn(260)} style={styles.told}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={HEADING_SCALE}
            style={[words.text, styles.what, { color: paper.dim }]}>
            {session ? setOf(session) : `${name}, estimated 1-rep max`}
          </Text>
          {session && (
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
              {estimate(session)}
            </Text>
          )}
        </Animated.View>
        <Thread
          of={lift.exercise_id}
          points={points}
          width={width}
          height={104}
          least={LEAST}
          up={gainOf(lift) > 0}
          dots
          from={String(whole(lift.sessions[0].e1rm, unit))}
          read={session ? read : null}
          onRead={setRead}
          label={`${name}, estimated 1-rep max`}
          say={(i) => `${setOf(lift.sessions[i])}, ${estimate(lift.sessions[i])}`}
          style={styles.line}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  lifter: { position: 'absolute' },
  lift: { alignSelf: 'flex-start', minHeight: 76, paddingBottom: 18 },
  pressed: { opacity: 0.6 },
  named: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrink: { flexShrink: 1 },
  name: { lineHeight: 22 },
  closed: { opacity: 0 },
  figures: { flexDirection: 'row', alignItems: 'baseline', gap: 9 },
  figure: { fontSize: 32, lineHeight: 36, fontWeight: '700', letterSpacing: -1.12 },
  days: { marginTop: 22 },
  told: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  what: { flexShrink: 1 },
  line: { marginTop: 6 },
});
