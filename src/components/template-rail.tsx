import { Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { hex, radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';

const SHOWN = 2;
const SHADE_WIDTH = 72;
/** Scroll distance from the end over which the shade fades away. */
const SHADE_FADE = 48;

/** Exercise names without their equipment: "Bench Press (Barbell)" is "Bench Press" here. */
const exerciseNames = (template: TemplateSummary) =>
  template.exercise_names?.split(', ').map((name) => name.replace(/ \(.*\)$/, '')) ?? [];

type Props = {
  templates: TemplateSummary[];
  onOpen: (template: TemplateSummary) => void;
  onNew: () => void;
};

/** Templates in one swipeable row. A shade on the right edge shows there are more, and clears at the end. */
export function TemplateRail({ templates, onOpen, onNew }: Props) {
  const c = useColors();
  const page = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].background;
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.round(screenWidth * 0.42);
  const card = ({ pressed }: { pressed: boolean }) => [
    styles.card,
    { width, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 },
  ];

  const left = useSharedValue(0);
  const contentWidth = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    left.set(e.contentOffset.x + e.layoutMeasurement.width);
    contentWidth.set(e.contentSize.width);
  });
  const shade = useAnimatedStyle(() => ({
    opacity: interpolate(contentWidth.get() - left.get(), [0, SHADE_FADE], [0, 1], 'clamp'),
  }));

  if (templates.length === 0) {
    return (
      <View style={styles.rail}>
        <View style={styles.content}>
          <Pressable accessibilityRole="button" onPress={onNew} style={card}>
            <Text style={[styles.name, { color: c.accent }]}>New Template</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.rail}>
      <Animated.ScrollView
        horizontal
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
            <Pressable key={t.id} accessibilityRole="button" onPress={() => onOpen(t)} style={card}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
                {t.name}
              </Text>
              <View>
                {names.slice(0, SHOWN).map((name, i) => (
                  <View key={i} style={styles.exercise}>
                    <Text style={[styles.exerciseName, { color: c.textSecondary }]} numberOfLines={1}>
                      {name}
                    </Text>
                    {i === SHOWN - 1 && more > 0 && (
                      <Text style={[styles.more, { color: c.textSecondary }]}>+{more}</Text>
                    )}
                  </View>
                ))}
              </View>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.shade,
          { experimental_backgroundImage: `linear-gradient(90deg, ${page}00, ${page})` },
          shade,
        ]}
      />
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
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  name: { fontSize: 17, fontWeight: '600' },
  exercise: { flexDirection: 'row', gap: spacing.xs },
  exerciseName: { flexShrink: 1, fontSize: 14, lineHeight: 19 },
  more: { fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums'] },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0, width: SHADE_WIDTH },
});
