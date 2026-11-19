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
const TEXT_SCALE = 1.5;

/** Exercise names without their equipment: "Bench Press (Barbell)" is "Bench Press" here. */
const exerciseNames = (template: TemplateSummary) => template.exercise_names?.split(', ').map(withoutEquipment) ?? [];

type Props = {
  templates: TemplateSummary[];
  onOpen: (template: TemplateSummary) => void;
  onNew: () => void;
};

/**
 * Adds a template: tinted, so it reads as the action and not as one of them. The tint lies on the
 * card colour, so in dark mode it's raised like the cards beside it. The plus sits on the line a
 * template's name takes, and grows with the text.
 */
function NewCard({ width, onPress }: { width: number; onPress: () => void }) {
  const c = useColors();
  const scale = Math.min(useWindowDimensions().fontScale, TEXT_SCALE);
  const size = Math.round(26 * scale);
  const plus = { width: size, height: size, marginTop: (styles.name.lineHeight * scale - size) / 2 };
  return (
    <PressScale
      accessibilityLabel="New Template"
      onPress={onPress}
      style={[styles.card, styles.newCard, { width, backgroundColor: c.surface }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.accentTint }]} />
      <View style={[styles.plus, plus, { backgroundColor: c.accent }]}>
        <Icon ios="plus" android="add" size={Math.round(14 * scale)} weight="semibold" color={c.onPageAccent} />
      </View>
      <Text style={[styles.name, { color: c.onTint }]} numberOfLines={2} maxFontSizeMultiplier={TEXT_SCALE}>
        New Template
      </Text>
    </PressScale>
  );
}

/**
 * Templates in one swipeable row, ending in New Template. A shade on the right edge shows there are
 * more, and clears at the end.
 */
export function TemplateRail({ templates, onOpen, onNew }: Props) {
  const c = useColors();
  const page = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].background;
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.round(screenWidth * 0.42);
  const card = [styles.card, { width, backgroundColor: c.surface }];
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
        {templates.map((t) => {
          const names = exerciseNames(t);
          const more = names.length - SHOWN;
          return (
            <PressScale
              key={t.id}
              accessibilityLabel={[t.name, ...names].join(', ')}
              onPress={() => onOpen(t)}
              style={card}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={2} maxFontSizeMultiplier={TEXT_SCALE}>
                {t.name}
              </Text>
              <View>
                {names.slice(0, SHOWN).map((name, i) => (
                  <View key={i} style={styles.exercise}>
                    <Text
                      style={[styles.exerciseName, { color: c.textSecondary }]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={TEXT_SCALE}>
                      {name}
                    </Text>
                    {i === SHOWN - 1 && more > 0 && (
                      <Text style={[styles.more, { color: c.textSecondary }]} maxFontSizeMultiplier={TEXT_SCALE}>
                        +{more}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </PressScale>
          );
        })}
        <NewCard width={width} onPress={onNew} />
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[styles.shade, { width: shadeWidth }, shadeImage, shade]} />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { marginHorizontal: -spacing.md, marginTop: spacing.xs },
  content: { flexDirection: 'row', paddingHorizontal: spacing.md, gap: spacing.sm },
  card: {
    minHeight: 124,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.sm,
  },
  newCard: { overflow: 'hidden', justifyContent: 'space-between' },
  plus: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  // iOS Headline and Subheadline.
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  exercise: { flexDirection: 'row', gap: spacing.xs },
  exerciseName: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
  // At the card's edge, so the counts line up from card to card.
  more: { marginLeft: 'auto', fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0 },
});
