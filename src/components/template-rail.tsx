import type { ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { hex, radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import { withoutEquipment } from '@/lib/labels';

const SHOWN = 3;
/** The narrowest the edge shade gets, where the next card peeks out less than this. */
const SHADE_MIN = 32;
/** Scroll distance from the end over which the shade fades away. */
const SHADE_FADE = 48;
/** Card text follows Dynamic Type up to here; past it a card would hold one word a line. */
export const RAIL_TEXT_SCALE = 1.5;

/** A rail card's width: two fit across, and the next peeks in. */
export const useRailCardWidth = () => Math.round(useWindowDimensions().width * 0.42);

/** Exercise names without their equipment: "Bench Press (Barbell)" is "Bench Press" here. */
const exerciseNames = (template: TemplateSummary) => template.exercise_names?.split(', ').map(withoutEquipment) ?? [];

/**
 * Cards in one swipeable row, from the page's edge to edge, snapping a card at a time. A shade on the
 * right edge shows there are more, and clears at the end.
 */
export function Rail({ children }: { children: ReactNode }) {
  const page = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].background;
  const { width: screenWidth } = useWindowDimensions();
  const width = useRailCardWidth();
  // As wide as the next card's peek, so it doesn't wash over the cards fully in view.
  const shadeWidth = Math.max(screenWidth - spacing.md - 2 * (width + spacing.sm), SHADE_MIN);

  const left = useSharedValue(0);
  const contentWidth = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    left.set(e.contentOffset.x + e.layoutMeasurement.width);
    contentWidth.set(e.contentSize.width);
  });
  const shade = useAnimatedStyle(() => ({
    opacity: interpolate(contentWidth.get() - left.get(), [0, SHADE_FADE], [0, 1], 'clamp'),
  }));
  const shadeImage = { experimental_backgroundImage: `linear-gradient(90deg, ${page}00, ${page})` };

  return (
    <View style={styles.rail}>
      <Animated.ScrollView
        horizontal
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        snapToInterval={width + spacing.sm}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={(e) => left.set(e.nativeEvent.layout.width)}
        onContentSizeChange={(w) => contentWidth.set(w)}
        contentContainerStyle={styles.content}>
        {children}
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[styles.shade, { width: shadeWidth }, shadeImage, shade]} />
    </View>
  );
}

/**
 * The action that ends a rail: tinted, so it reads as the action and not as one of the cards. The tint
 * lies on the card colour, so in dark mode it's raised like the cards beside it. The plus sits on the
 * line a card's name takes, and grows with the text.
 */
export function RailAction({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  const width = useRailCardWidth();
  const scale = Math.min(useWindowDimensions().fontScale, RAIL_TEXT_SCALE);
  const size = Math.round(26 * scale);
  const plus = { width: size, height: size, marginTop: (railStyles.name.lineHeight * scale - size) / 2 };
  return (
    <PressScale
      accessibilityLabel={title}
      onPress={onPress}
      style={[railStyles.card, styles.action, { width, backgroundColor: c.surface }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.accentTint }]} />
      <View style={[styles.plus, plus, { backgroundColor: c.accent }]}>
        <Icon ios="plus" android="add" size={Math.round(14 * scale)} weight="semibold" color={c.onPageAccent} />
      </View>
      <Text style={[railStyles.name, { color: c.onTint }]} numberOfLines={2} maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
        {title}
      </Text>
    </PressScale>
  );
}

type Props = {
  templates: TemplateSummary[];
  onOpen: (template: TemplateSummary) => void;
  onNew: () => void;
};

/** Templates, each with its first exercises, ending in New Template. */
export function TemplateRail({ templates, onOpen, onNew }: Props) {
  const c = useColors();
  const width = useRailCardWidth();

  return (
    <Rail>
      {templates.map((t) => {
        const names = exerciseNames(t);
        const more = names.length - SHOWN;
        return (
          <PressScale
            key={t.id}
            accessibilityLabel={[t.name, ...names].join(', ')}
            onPress={() => onOpen(t)}
            style={[railStyles.card, { width, backgroundColor: c.surface }]}>
            <Text style={[railStyles.name, { color: c.text }]} numberOfLines={2} maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
              {t.name}
            </Text>
            <View>
              {names.slice(0, SHOWN).map((name, i) => (
                <View key={i} style={styles.exercise}>
                  <Text
                    style={[railStyles.line, { color: c.textSecondary }]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
                    {name}
                  </Text>
                  {i === SHOWN - 1 && more > 0 && (
                    <Text style={[styles.more, { color: c.textSecondary }]} maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
                      +{more}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          </PressScale>
        );
      })}
      <RailAction title="New Template" onPress={onNew} />
    </Rail>
  );
}

export const railStyles = StyleSheet.create({
  card: {
    minHeight: 124,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.sm,
  },
  // iOS Headline and Subheadline.
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  line: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
});

const styles = StyleSheet.create({
  rail: { marginHorizontal: -spacing.md, marginTop: spacing.xs },
  content: { flexDirection: 'row', paddingHorizontal: spacing.md, gap: spacing.sm },
  action: { overflow: 'hidden', justifyContent: 'space-between' },
  plus: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  exercise: { flexDirection: 'row', gap: spacing.xs },
  // At the card's edge, so the counts line up from card to card.
  more: { marginLeft: 'auto', fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0 },
});
