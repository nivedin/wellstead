import { useRef, type ComponentRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import { dimmed, hueShifted, mixed } from '@/lib/colors';

export type Rect = { x: number; y: number; width: number; height: number };

export const CARD_RADIUS = 24;

/** How each card turns from the accent's gradient: neighbours on the wheel, then a darker one. */
const cards = [
  { hue: 0, brightness: 1 },
  { hue: 30, brightness: 1 },
  { hue: -40, brightness: 0.85 },
  { hue: 12, brightness: 1 },
  { hue: 0, brightness: 0.65 },
];

/** A card's grainy gradient, set by its place in the deck. Neighbours never share colours or layout. */
export function CardGradient({ index }: { index: number }) {
  const { gradient } = useColors();
  const { hue, brightness } = cards[index % cards.length];
  const light = (color: string) => dimmed(hueShifted(color, hue), brightness);
  const colors = {
    base: gradient.base,
    left: light(gradient.left),
    right: light(gradient.right),
    // Dimmer than the header's, so the names along the bottom stay readable.
    low: dimmed(light(mixed(gradient.low, gradient.right, 0.5)), 0.85),
  };
  return <GrainyGradient colors={colors} seed={4 + index * 9} still />;
}

export function useCardSize() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.round(Math.min(width * 0.62, 280));
  return { screenWidth: width, width: cardWidth, height: Math.round(cardWidth * 1.18) };
}

const MAX_NAMES = 5;

/** The face of a template card: its name and what's in it. */
export function CardFront({ template }: { template: TemplateSummary }) {
  const names = template.exercise_names ? template.exercise_names.split(', ') : [];
  const more = names.length - MAX_NAMES;
  return (
    <View style={styles.front}>
      <Text style={styles.frontTitle} numberOfLines={3}>
        {template.name}
      </Text>
      <View style={styles.frontNames}>
        {names.slice(0, MAX_NAMES).map((name, i) => (
          <Text key={i} style={styles.frontName} numberOfLines={1}>
            {name}
          </Text>
        ))}
        {more > 0 && <Text style={styles.frontMore}>+{more}</Text>}
      </View>
    </View>
  );
}

type Props = {
  templates: TemplateSummary[];
  /** The card currently lifted out of the deck, drawn elsewhere. */
  liftedId: string | null;
  onOpen: (template: TemplateSummary, rect: Rect, index: number) => void;
  onNew: () => void;
};

/** Templates as a horizontal deck. Neighbours tilt away; tapping the centre card lifts it out. */
export function TemplateDeck({ templates, liftedId, onOpen, onNew }: Props) {
  const c = useColors();
  const { screenWidth, width, height } = useCardSize();
  const interval = Math.round(width * 0.84);
  const scrollX = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const cards = useRef(new Map<string, ComponentRef<typeof View>>());

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x);
  });

  if (templates.length === 0) {
    return (
      <View style={[styles.deck, { height }]}>
        <PressScale
          onPress={onNew}
          style={[styles.ghost, { width, height, borderColor: c.accent }]}
          accessibilityLabel="New Template">
          <Icon ios="plus" android="add" size={28} color={c.accent} />
          <Text style={[styles.ghostTitle, { color: c.accent }]}>New Template</Text>
        </PressScale>
      </View>
    );
  }

  const press = (template: TemplateSummary, index: number) => {
    // A side card comes to the centre first; only the centre card opens.
    if (Math.round(scrollX.get() / interval) !== index) {
      scrollRef.current?.scrollTo({ x: index * interval, animated: true });
      return;
    }
    cards.current.get(template.id)?.measureInWindow((x, y, w, h) => {
      onOpen(template, { x: x + (w - width) / 2, y: y + (h - height) / 2, width, height }, index);
    });
  };

  return (
    <Animated.ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={interval}
      decelerationRate="fast"
      disableIntervalMomentum
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={styles.deck}
      contentContainerStyle={{ paddingHorizontal: (screenWidth - width) / 2, paddingVertical: spacing.md }}>
      {templates.map((t, i) => (
        <DeckCard
          key={t.id}
          index={i}
          interval={interval}
          scrollX={scrollX}
          last={i === templates.length - 1}
          hidden={t.id === liftedId}
          size={{ width, height }}
          onPress={() => press(t, i)}>
          <View
            ref={(view) => {
              if (view) cards.current.set(t.id, view);
              else cards.current.delete(t.id);
            }}
            collapsable={false}
            style={[styles.card, { width, height }]}>
            <CardGradient index={i} />
            <CardFront template={t} />
          </View>
        </DeckCard>
      ))}
    </Animated.ScrollView>
  );
}

type DeckCardProps = {
  index: number;
  interval: number;
  scrollX: SharedValue<number>;
  last: boolean;
  hidden: boolean;
  size: { width: number; height: number };
  onPress: () => void;
  children: React.ReactNode;
};

function DeckCard({ index, interval, scrollX, last, hidden, size, onPress, children }: DeckCardProps) {
  const style = useAnimatedStyle(() => {
    // 0 at the centre, -1 one card to the right, 1 one card to the left.
    const d = (scrollX.get() - index * interval) / interval;
    return {
      zIndex: 100 - Math.round(Math.abs(d) * 10),
      opacity: hidden ? 0 : interpolate(Math.abs(d), [0, 1, 2.5], [1, 0.8, 0], Extrapolation.CLAMP),
      transform: [
        { perspective: 1200 },
        { translateX: interpolate(d, [-1, 0, 1], [-size.width * 0.06, 0, size.width * 0.06], Extrapolation.CLAMP) },
        { rotateY: `${interpolate(d, [-1, 0, 1], [-34, 0, 34], Extrapolation.CLAMP)}deg` },
        { scale: interpolate(Math.abs(d), [0, 1], [1, 0.86], Extrapolation.CLAMP) },
      ],
    };
  });

  // A band of light that slides across the face as the card moves.
  const sheen = useAnimatedStyle(() => {
    const d = (scrollX.get() - index * interval) / interval;
    return {
      opacity: interpolate(Math.abs(d), [0, 0.35], [0.35, 1], Extrapolation.CLAMP),
      transform: [{ translateX: interpolate(d, [-1, 1], [-size.width, size.width]) }, { rotate: '18deg' }],
    };
  });

  return (
    <Animated.View style={[{ marginRight: last ? 0 : interval - size.width }, style]}>
      <PressScale onPress={onPress} scale={0.96}>
        {children}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sheenClip]}>
          <Animated.View style={[styles.sheen, { height: size.height * 2, top: -size.height / 2 }, sheen]} />
        </View>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  deck: { marginHorizontal: -spacing.md, overflow: 'visible' },
  card: {
    borderRadius: CARD_RADIUS,
    borderCurve: 'continuous',
    overflow: 'hidden',
    boxShadow: '0 18px 30px -18px rgba(60, 8, 28, 0.7)',
  },
  sheenClip: { borderRadius: CARD_RADIUS, overflow: 'hidden' },
  sheen: {
    position: 'absolute',
    left: '35%',
    width: '30%',
    experimental_backgroundImage:
      'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.14), rgba(255,255,255,0))',
  },
  front: { flex: 1, padding: spacing.lg - 2, justifyContent: 'space-between' },
  frontTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '700', letterSpacing: -0.3 },
  frontNames: { gap: 3 },
  frontName: { color: 'rgba(255, 255, 255, 0.78)', fontSize: 15, fontWeight: '500' },
  frontMore: { color: 'rgba(255, 255, 255, 0.55)', fontSize: 15, fontWeight: '600' },
  ghost: {
    alignSelf: 'center',
    borderRadius: CARD_RADIUS,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  ghostTitle: { fontSize: 17, fontWeight: '600' },
});
