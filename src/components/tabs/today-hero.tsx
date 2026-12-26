import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { useAccent, useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn } from '@/lib/motion';
import type { TodayFit } from '@/lib/tabs/fit';
import { shotOf } from '@/lib/tabs/shot';
import { firstNames } from '@/lib/today';
import { formatDuration } from '@/lib/units';
import type { Hero } from '@/lib/use-today';

import { EDGE, PR, RoundButton, useRoom, words } from './parts';
import { seen, TodayStage } from './today-stage';

/** The one button, by what the day holds. */
const does: Record<Hero['state'], { title: string; calm?: boolean; swaps?: boolean }> = {
  ready: { title: 'Start', swaps: true },
  back: { title: 'Start', swaps: true },
  first: { title: 'Start', swaps: true },
  progress: { title: 'Resume' },
  done: { title: 'View Summary', calm: true },
  rest: { title: 'Train Anyway', calm: true },
};

type Props = {
  greeting: string;
  date: string;
  /** Undefined until it's known: the page stands without it meanwhile. */
  hero: Hero | undefined;
  fit: TodayFit;
  /** The status bar's height. */
  top: number;
  /** How far the page is scrolled. */
  scrolled: SharedValue<number>;
  /** It's in view, so its clock counts. */
  inView: boolean;
  onButton: () => void;
  onSwap: () => void;
};

/** Today's first screen: what the day holds, held up on a bar, and the one thing to do about it. */
export function TodayHero({ greeting, date, hero, fit, top, scrolled, inView, onButton, onSwap }: Props) {
  const paper = usePaper();
  const accent = useAccent();
  const still = useReducedMotion();
  // It stays a little behind as the page goes, and dims.
  const stage = useAnimatedStyle(() => {
    const y = Math.max(0, scrolled.get());
    return { ...seen(1 - y / 520), transform: [{ translateY: still ? 0 : y * 0.36 }] };
  });
  const act = hero && does[hero.state];

  return (
    <View style={{ height: fit.height }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, stage]}>
        {hero && (
          <TodayStage
            fit={fit.fit}
            dark={paper.dark}
            accent={accent}
            shot={shotOf(hero)}
            share={hero.state === 'progress' ? hero.share : 0}
            ticking={inView}
          />
        )}
      </Animated.View>
      {hero && <View accessible accessibilityLabel={stands(hero)} style={[styles.stands, { top: fit.fit.y + 130 * fit.fit.k, height: 300 * fit.fit.k }]} />}

      <View style={[styles.header, { top: top + 1 }]}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          // iOS takes no least size, and would make a long one tiny: that's cut short.
          adjustsFontSizeToFit={greeting.length <= 32}
          minimumFontScale={0.8}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[styles.greeting, { color: paper.ink }]}>
          {greeting}
        </Text>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
          {date}
        </Text>
      </View>

      {hero && (
        <Animated.View key={`${hero.state} ${hero.state === 'rest' ? '' : hero.name}`} entering={fadeIn(320)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <Under hero={hero} top={top + 47} />
          <View pointerEvents="none" style={[styles.foot, { bottom: fit.height - fit.foot }]}>
            <Said hero={hero} />
          </View>
        </Animated.View>
      )}

      {hero && act && (
        <Animated.View entering={fadeIn(320)} style={[styles.act, { top: fit.buttons }]}>
          <View style={styles.go}>
            <GoButton kind={act.title} title={act.title} hushed={act.calm} onPress={onButton} />
          </View>
          {act.swaps && (
            <RoundButton icon={{ ios: 'arrow.triangle.2.circlepath', android: 'sync' }} label="Choose Another" onPress={onSwap} />
          )}
        </Animated.View>
      )}
    </View>
  );
}

/** The picture in words, for a screen reader: what stands on the bar or behind the lifter. */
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
    <View pointerEvents="none" style={[styles.under, { top }]}>
      {running && (
        <View style={[styles.live, { backgroundColor: c.accent, boxShadow: `0 0 10px 1px ${c.accent}` }]} />
      )}
      {done && <Icon ios="checkmark" android="check" size={16} weight="bold" color={paper.ink} />}
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, styles.shrink, { color: paper.dim }]}>
        {text}
      </Text>
    </View>
  );
}

/** The two lines over the button. */
function Said({ hero }: { hero: Hero }) {
  const paper = usePaper();
  const c = useColors();
  const room = useRoom(useWindowDimensions().width - 2 * EDGE, 17);
  const line = (text: string | undefined, strong = false) => (
    <Text
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      numberOfLines={1}
      style={[words.text, strong && words.strong, { color: strong ? paper.ink : paper.dim }]}>
      {text ?? ' '}
    </Text>
  );

  if (hero.state === 'done') {
    const count = (value: number, unit: string) => (
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, { color: paper.dim }]}>
        <Text style={[styles.count, { color: paper.ink }]}>{value.toLocaleString()}</Text> {unit}
      </Text>
    );
    return (
      <View style={styles.done}>
        <View style={styles.counts}>
          {hero.total.word !== 'min' && count(hero.minutes, 'min')}
          {count(hero.sets, hero.sets === 1 ? 'set' : 'sets')}
        </View>
        {hero.best && (
          <View style={styles.best}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, styles.shrink, { color: paper.ink }]}>
              {hero.best.name} {hero.best.set}
            </Text>
            <PR />
          </View>
        )}
      </View>
    );
  }

  if (hero.state === 'progress') {
    return (
      <>
        {line(hero.now ? [hero.now.name, hero.now.value].filter(Boolean).join('  ') : undefined, true)}
        {line(hero.sets)}
      </>
    );
  }

  if (hero.state === 'rest') {
    return (
      <>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
          <Text style={[words.strong, { color: paper.ink }]}>{hero.next?.name ?? ' '}</Text>
          {hero.next && `  ${hero.next.when}`}
        </Text>
        {line(hero.next?.trains)}
      </>
    );
  }

  return (
    <>
      {hero.lift ? (
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, words.strong, { color: paper.ink }]}>
          {hero.lift.name}
          {'  '}
          {hero.lift.value}
          {hero.lift.gain && <Text style={{ color: c.accent }}>{`  ${hero.lift.gain}`}</Text>}
        </Text>
      ) : (
        line(hero.first && firstNames(hero.first, 3, room), true)
      )}
      {line(hero.size)}
    </>
  );
}

const styles = StyleSheet.create({
  stands: { position: 'absolute', left: EDGE, right: EDGE },
  header: { position: 'absolute', left: EDGE, right: EDGE, height: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.44 },
  under: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', alignItems: 'center', gap: 7 },
  live: { width: 8, height: 8, borderRadius: 4 },
  shrink: { flexShrink: 1 },
  foot: { position: 'absolute', left: EDGE, right: EDGE },
  act: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', gap: 12 },
  go: { flex: 1 },
  done: { alignItems: 'center', gap: 4 },
  counts: { flexDirection: 'row', justifyContent: 'center', gap: 34 },
  count: { fontSize: 46, lineHeight: 48, fontWeight: '700', letterSpacing: -1.6 },
  best: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
});
