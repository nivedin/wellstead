import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';

import { Away, Glides } from '@/components/glide/glide';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { useAccent, useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn } from '@/lib/motion';
import { heavyWidth } from '@/lib/system-font';
import { lettersFoot, type TodayFit } from '@/lib/tabs/fit';
import { bigOf, litOf } from '@/lib/tabs/near';
import { firstNames } from '@/lib/today';
import { formatDuration, formatHoursMinutes } from '@/lib/units';
import type { Hero } from '@/lib/use-today';

import { CloseUp } from './close-up';
import { EDGE, PR, RoundButton, useRoom, words } from './parts';
import { ME, MeButton } from './tab-head';

/** The one button, by what the day holds. */
export const does: Record<Hero['state'], { title: string; calm?: boolean; swaps?: boolean }> = {
  ready: { title: 'Start', swaps: true },
  back: { title: 'Start', swaps: true },
  first: { title: 'Start', swaps: true },
  progress: { title: 'Resume' },
  done: { title: 'View Summary', calm: true },
  rest: { title: 'Train Anyway', calm: true },
};

type Props = {
  greeting: Greeting;
  /** When it began. */
  today: number;
  /** Undefined until it's known: the page stands without it meanwhile. */
  hero: Hero | undefined;
  fit: TodayFit;
  /** The status bar's height. */
  top: number;
  /** How far the page is scrolled. */
  scrolled: SharedValue<number>;
  /** It's in view, so its clock counts. */
  inView: boolean;
  /** Its picture is there already as it comes: onboarding ended on it. */
  there: boolean;
  /** Where onboarding ends on it the name comes to the greeting from where it was typed: this is where to, and how that's there. */
  who?: Who;
  onButton: () => void;
  onSwap: () => void;
};

/** Today's first screen: the day in giant letters over the part of the body it's for, and the one thing to do about it. */
export function TodayHero({ greeting, today, hero, fit, top, scrolled, inView, there, who, onButton, onSwap }: Props) {
  const paper = usePaper();
  const accent = useAccent();
  const { width, fontScale } = useWindowDimensions();
  const room = useRoom(width - 2 * EDGE, 17);
  const act = hero && does[hero.state];
  // Where the same is over it already, it's there as that goes.
  const comes = there ? undefined : fadeIn(320);
  const lines = hero ? said(hero, room).filter(Boolean) : [];
  const foot = lettersFoot(fit, lines.length, Math.min(MAX_TEXT_SCALE, fontScale));

  return (
    <View style={{ height: fit.height }}>
      {hero && (
        <>
          <CloseUp
            lit={litOf(hero)}
            big={bigOf(hero)}
            dark={paper.dark}
            accent={accent}
            fit={fit.fit}
            foot={foot}
            inView={inView}
            there={there}
            scrolled={scrolled}
          />
          <View accessible accessibilityLabel={stands(hero)} style={[styles.stands, { top: top + 71, height: foot - top - 71 }]} />
        </>
      )}

      <Away by={-8} style={[styles.header, { top: top + 1 }]}>
        <Hello {...greeting} today={today} who={who} />
        <MeButton />
      </Away>

      {hero && (
        <Animated.View
          key={`${hero.state} ${hero.state === 'rest' ? '' : hero.name}`}
          entering={comes}
          needsOffscreenAlphaCompositing
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}>
          <Under hero={hero} top={top + 47} />
          <View pointerEvents="none" style={[styles.foot, { bottom: fit.height - fit.foot }]}>
            {lines}
          </View>
        </Animated.View>
      )}

      {hero && act && (
        // As one: Android would fade each thing on it on its own, and a button's dark one through its white one.
        <Animated.View entering={comes} needsOffscreenAlphaCompositing style={[styles.act, { top: fit.buttons }]}>
          <Glides as="go" style={styles.go}>
            <GoButton kind={act.title} title={act.title} hushed={act.calm} onPress={onButton} />
          </Glides>
          {act.swaps && (
            <Glides as="round">
              <RoundButton icon={{ ios: 'arrow.triangle.2.circlepath', android: 'sync' }} label="Choose Another" onPress={onSwap} />
            </Glides>
          )}
        </Animated.View>
      )}
    </View>
  );
}

type Greeting = { hello: string; name: string };
type Who = Pick<ComponentProps<typeof Animated.View>, 'ref' | 'style'>;
/** The greeting, how small it's made for a long name before that's cut short, and what's between it and the date. */
const HELLO = { size: 20, line: 26, track: -0.44, least: 0.8, apart: 12 };

/** The greeting and the date, which leaves the weekday out where a name needs the room. */
function Hello({ hello, name, today, who }: Greeting & { today: number; who?: Who }) {
  const paper = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const text = Math.min(MAX_TEXT_SCALE, fontScale);
  const room = width - EDGE - ME - HELLO.apart;
  const greeting = [hello, name].filter(Boolean).join(' ');
  const wide = (heavyWidth(greeting, HELLO.size) + HELLO.track * greeting.length) * text;
  const day = (weekday?: 'short') => new Date(today).toLocaleDateString(undefined, { weekday, day: 'numeric', month: 'short' });
  // It isn't heavy, so it's narrower than that.
  const left = (date: string) => room - 0.94 * heavyWidth(date, 17) * text;
  const date = left(day('short')) >= wide ? day('short') : day();
  const size = HELLO.size * Math.min(1, Math.max(HELLO.least, left(date) / wide));
  const style = [styles.greeting, { fontSize: size, color: paper.ink }];
  const named = (
    <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={style}>
      {name}
    </Text>
  );
  return (
    <>
      <View accessible accessibilityRole="header" accessibilityLabel={greeting} style={[styles.hello, { gap: size * 0.23 }]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={style}>
          {hello}
        </Text>
        {name !== '' && (
          // It goes on to Profile, whose name that is.
          <Glides as="who" style={styles.shrink}>
            {who ? (
              <Animated.View collapsable={false} {...who}>
                {named}
              </Animated.View>
            ) : (
              named
            )}
          </Glides>
        )}
      </View>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
        {date}
      </Text>
    </>
  );
}

/** The giant letters, for a screen reader. */
function stands(hero: Hero): string {
  switch (hero.state) {
    case 'progress':
      return `${hero.name}, ${formatDuration((Date.now() - hero.startedAt) / 1000)}`;
    case 'done':
      return `${hero.name}, ${hero.total.figures} ${hero.total.word}`;
    case 'rest':
      return 'Rest Day';
    default:
      return hero.name;
  }
}

/** Under the greeting: why this workout, or which one is running or done. */
function Under({ hero, top }: { hero: Hero; top: number }) {
  const paper = usePaper();
  const c = useColors();
  const running = hero.state === 'progress';
  const done = hero.state === 'done';
  const text = running || done ? hero.name : hero.reason;
  if (!text) return null;
  return (
    <Away by={-8} pointerEvents="none" style={[styles.under, { top }]}>
      {running && (
        <View style={[styles.live, { backgroundColor: c.accent, boxShadow: `0 0 10px 1px ${c.accent}` }]} />
      )}
      {done && <Icon ios="checkmark" android="check" size={16} weight="bold" color={paper.ink} />}
      <Glides as={running || done ? 'name' : null} style={styles.shrink}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
          {text}
        </Text>
      </Glides>
    </Away>
  );
}

/** The lines over the button: as many as there's something to say in. A line so wide has `room` for so many letters. */
function said(hero: Hero, room: number): ReactNode[] {
  switch (hero.state) {
    case 'progress':
      return [hero.now && <Lift key="now" {...hero.now} />, hero.sets && <Line key="sets" strong={!hero.now}>{hero.sets}</Line>];
    case 'done': {
      // Where nothing was lifted, the time is in the giant letters.
      const time = hero.total.word !== 'min' && formatHoursMinutes(hero.minutes * 60);
      return [
        hero.best && (
          <Lift key="best" still name={hero.best.name} value={hero.best.set}>
            <PR />
          </Lift>
        ),
        <Line key="came" strong={!hero.best}>
          {[time, `${hero.sets} ${hero.sets === 1 ? 'set' : 'sets'}`].filter(Boolean).join(' · ')}
        </Line>,
      ];
    }
    case 'rest':
      return [
        hero.next && (
          <View key="next" style={styles.lift}>
            <Line strong>{hero.next.name}</Line>
            <Line>{hero.next.when}</Line>
          </View>
        ),
        hero.next?.trains && <Line key="trains">{hero.next.trains}</Line>,
      ];
    default:
      return [
        hero.lift ? (
          <Lift key="lift" name={hero.lift.name} value={hero.lift.value}>
            {hero.lift.gain && <Gain>{hero.lift.gain}</Gain>}
          </Lift>
        ) : (
          hero.first && <Line key="first" strong>{firstNames(hero.first, 3, room)}</Line>
        ),
        hero.size && <Line key="size" as="size">{hero.size}</Line>,
      ];
  }
}

/** `as` what it goes on to the workout's own page, if it does. */
export function Line({ strong = false, as, children }: { strong?: boolean; as?: string; children: string }) {
  const paper = usePaper();
  return (
    <Glides as={as ?? null} style={styles.shrink}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        numberOfLines={1}
        style={[words.text, strong && words.strong, { color: strong ? paper.ink : paper.dim }]}>
        {children}
      </Text>
    </Glides>
  );
}

type LiftProps = {
  name: string;
  value: string | null;
  /** It's only looked back at: a workout's page has no such line. */
  still?: boolean;
  children?: ReactNode;
};

/** An exercise and its set. Without room for both the name is cut short, never the figures. */
export function Lift({ name, value, still = false, children }: LiftProps) {
  const paper = usePaper();
  return (
    <View style={styles.lift}>
      <Line strong as={still ? undefined : 'lift'}>
        {name}
      </Line>
      {value && (
        <Glides as={still ? null : 'value'}>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
            {value}
          </Text>
        </Glides>
      )}
      {children}
    </View>
  );
}

function Gain({ children }: { children: string }) {
  const c = useColors();
  return (
    <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: c.accent }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  stands: { position: 'absolute', left: EDGE, right: EDGE },
  header: { position: 'absolute', left: EDGE, right: 0, height: 48, flexDirection: 'row', alignItems: 'center' },
  hello: { flex: 1, flexDirection: 'row', marginRight: HELLO.apart },
  greeting: { lineHeight: HELLO.line, fontWeight: '700', letterSpacing: HELLO.track },
  under: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', alignItems: 'center', gap: 7 },
  live: { width: 8, height: 8, borderRadius: 4 },
  shrink: { flexShrink: 1 },
  foot: { position: 'absolute', left: EDGE, right: EDGE },
  act: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', gap: 12 },
  go: { flex: 1 },
  lift: { flexDirection: 'row', alignItems: 'center', gap: 9 },
});
