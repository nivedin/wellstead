import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { Mass, type Gain, type Reading } from '@/components/page/mass';
import { usePage } from '@/components/page/page';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { Worked } from '@/components/tabs/turntable';
import { useColors } from '@/constants/theme';
import { heavyWidth } from '@/lib/system-font';
import type { Stand } from '@/lib/tabs/stand';

const NAME = 34;
const NAME_LINE = 40;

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
  const { heading, headed } = usePage();
  const grown = Math.min(HEADING_SCALE, Math.max(1, fontScale));
  const lines = heavyWidth(named, NAME) * grown > (width - 2 * EDGE) * 1.12 ? 2 : 1;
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
        <Text
          accessibilityRole="header"
          numberOfLines={lines}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[styles.name, { height: lines * NAME_LINE * grown, color: paper.ink }]}>
          {name}
        </Text>
        <View style={[styles.under, { minHeight: 24 * grown }]}>{under}</View>
      </View>

      <Mass shown={shown} readings={readings} counted={counted} gain={gain} style={styles.figure} />

      <Worked
        as="past"
        glow={stand.glow}
        facing={facing}
        framing={stand.framing}
        arrives={arrives}
        onTap={onBody}
        label={trained}
        style={styles.body}
      />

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
  figure: { marginTop: 10 },
  // Its head is in front of the number, and what it came to in front of its hips.
  body: { marginTop: -50 },
  against: { marginTop: -96 },
  facts: { paddingHorizontal: EDGE, flexDirection: 'row', justifyContent: 'space-between' },
  fact: { fontSize: 34, lineHeight: 36, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
});
