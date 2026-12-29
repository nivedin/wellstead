import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import Animated, { ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Glides, type Piece } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { LEFT, Mass, massIn, massText, type Gain, type Reading } from '@/components/page/mass';
import { HEADING, usePage } from '@/components/page/page';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { Worked } from '@/components/tabs/turntable';
import { useColors } from '@/constants/theme';
import type { WorkedMuscle } from '@/lib/muscle-progress';
import { heavyWidth } from '@/lib/system-font';
import { framingFor, past, type Stand } from '@/lib/tabs/stand';
import { PAST } from '@/lib/tabs/turntable';
import { useWindowInsets } from '@/lib/window-insets';

const NAME = 34;
const NAME_LINE = 40;
/** How long the body takes to be there, once it's drawn. */
const DRAWS = 200;
/** The body's head is in front of the number. */
const CLIMBS = 50;

/** The line under the name, and what's between that and the number. */
const UNDER = 24;
const APART = 10;

/** The name as it's written on a page so wide, with the room for one that's `named`. */
function nameLook(name: string, named: string, width: number, grown: number, color: ColorValue) {
  const room = (width - 2 * EDGE) / (heavyWidth(named, NAME) * grown);
  const lines = room * 1.12 < 1 ? 2 : 1;
  const node = (
    <Text
      accessibilityRole="header"
      numberOfLines={lines}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      maxFontSizeMultiplier={HEADING_SCALE}
      style={[styles.name, { height: lines * NAME_LINE * grown, color }]}>
      {name}
    </Text>
  );
  const size = NAME * grown * (lines === 1 ? Math.min(1, room) : 1);
  return { lines, look: { of: 'text' as const, node, size, line: NAME_LINE * grown } };
}

/** What a workout came to as its page will have it: how that's known before the page is there. */
export function useCameTo(): (name: string, total: Reading, worked: WorkedMuscle[]) => { name: Piece; total: Piece; body: Piece } {
  const { ink } = usePaper();
  const { top } = useWindowInsets();
  const { width, fontScale } = useWindowDimensions();
  const grown = Math.min(HEADING_SCALE, Math.max(1, fontScale));
  return (name, total, worked) => {
    const from = top + HEADING;
    const { lines, look } = nameLook(name, name, width, grown, ink);
    const its = massIn([total], '', width);
    const down = from + (lines * NAME_LINE + UNDER) * grown + APART;
    return {
      name: { spot: { x: EDGE, y: from, width: width - 2 * EDGE, height: lines * NAME_LINE * grown }, look },
      total: {
        spot: { x: LEFT, y: down - its.over, width: width - LEFT, height: its.line },
        look: { of: 'text', node: massText(total.figure, its, ink), size: its.size, line: its.line },
      },
      body: {
        spot: { x: (width - PAST.width) / 2, y: down + its.height - CLIMBS, width: PAST.width, height: PAST.height },
        look: { of: 'stand', view: PAST, framing: framingFor(worked, past) },
      },
    };
  };
}

export type Fact = { figure: string; what: string; lit?: boolean };

/** How long it took: "52 min", or from an hour on, "1:05 hours". */
export function tookFact(seconds: number): Fact {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { figure: String(minutes), what: 'min' };
  return { figure: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`, what: 'hours' };
}

type Props = {
  name: string;
  /** Said under it. */
  under: ReactNode;
  /** The workout's own name, which the room for one is made for. */
  named: string;
  shown: Reading;
  /** Everything the number comes to say. */
  readings: Reading[];
  /** The number goes up to this as it's first seen. */
  counted?: ComponentProps<typeof Mass>['counted'];
  /** Said under the unit. */
  gain?: Gain | null;
  facts: Fact[];
  /** A set is being read: what the workout came to stands back. */
  quiet?: boolean;
  /** How the body stands, turning there with each new one. */
  stand: Stand;
  facing: { radians: number };
  /** It comes round to there as it's first seen. */
  arrives?: boolean;
  trained: string;
  /** Opens more of what was trained. */
  onBody?: () => void;
  /** What's under the body and against it. */
  children?: ReactNode;
};

/** What a workout came to: its name, the one large number, and the body it was for, with what it trained lit. */
export function CameTo({
  name,
  under,
  named,
  shown,
  readings,
  counted,
  gain,
  facts,
  quiet = false,
  stand,
  facing,
  arrives,
  trained,
  onBody,
  children,
}: Props) {
  const paper = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const { heading, headed, scroll } = usePage();
  const grown = Math.min(HEADING_SCALE, Math.max(1, fontScale));
  const { lines, look } = nameLook(name, named, width, grown, paper.ink);
  const drawn = useSharedValue(0);
  const pool = POOL[paper.dark ? 'dark' : 'light'];
  return (
    <View>
      <View
        pointerEvents="none"
        style={[
          styles.pool,
          { top: -heading, experimental_backgroundImage: `radial-gradient(62% 38% at 50% 48%, ${pool}, ${pool}00)` },
        ]}
      />
      <View
        style={styles.named}
        onLayout={(e) => headed.set(heading + lines * NAME_LINE * grown + e.nativeEvent.layout.y)}>
        <Glides as="name" look={look}>
          {look.node}
        </Glides>
        <View style={[styles.under, { minHeight: UNDER * grown }]}>{under}</View>
      </View>

      <Mass shown={shown} readings={readings} counted={counted} gain={gain} style={styles.figure} />

      <View>
        {/* Today has a part of it near: that steps back to here, and is there till this one is. */}
        <Glides as="body" look={{ of: 'stand', view: PAST, framing: stand.framing, drawn, scroll }} style={styles.stand}>
          <View />
        </Glides>
        <Worked
          as="past"
          glow={stand.glow}
          facing={facing}
          framing={stand.framing}
          arrives={arrives}
          onTap={onBody}
          onReady={() => drawn.set(withTiming(1, { duration: DRAWS, reduceMotion: ReduceMotion.Never }))}
          label={trained}
          style={styles.body}
        />
      </View>

      <Animated.View
        pointerEvents="none"
        style={[styles.against, { opacity: quiet ? 0.35 : 1, transitionProperty: 'opacity', transitionDuration: 150 }]}>
        <Facts facts={facts} />
      </Animated.View>
      {children}
    </View>
  );
}

/** What else there was to it, across the page. */
export function Facts({ facts }: { facts: Fact[] }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View style={styles.facts}>
      {facts.map(({ figure, what, lit }) => (
        <View key={what} accessible accessibilityLabel={`${figure} ${what}`}>
          <Text allowFontScaling={false} style={[styles.fact, { color: lit ? c.accent : paper.ink }]}>
            {figure}
          </Text>
          <Text maxFontSizeMultiplier={1.2} style={[words.small, { color: paper.dim }]}>
            {what}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The light that falls on the page behind the body. */
const POOL = { dark: '#1D1618', light: '#FFFFFF' };

const styles = StyleSheet.create({
  // It runs on under what comes after.
  pool: { position: 'absolute', left: 0, right: 0, height: 852 },
  named: { paddingHorizontal: EDGE },
  name: { fontSize: NAME, lineHeight: NAME_LINE, fontWeight: '700', letterSpacing: -1.1 },
  under: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  figure: { marginTop: APART },
  // What it came to is in front of its hips.
  body: { marginTop: -CLIMBS },
  stand: { position: 'absolute', alignSelf: 'center', top: -CLIMBS, width: PAST.width, height: PAST.height },
  against: { marginTop: -96 },
  facts: { paddingHorizontal: EDGE, flexDirection: 'row', justifyContent: 'space-between' },
  fact: { fontSize: 34, lineHeight: 36, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
});
