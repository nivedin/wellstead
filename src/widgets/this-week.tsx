import { Capsule, HStack, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityLabel,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  opacity,
  shapes,
  strokeBorder,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

// Relative, not `@/`: the build bundles this file on its own for the widget gallery, and only
// relative imports reach that bundle.
import { accents } from '../constants/accents';
import { weekdayNames } from '../lib/days';
import type { ThisWeekProps } from '../lib/widget-timeline';

/**
 * This week's workouts, the week streak, today's steps and a Monday-first row of days, with each
 * day's steps as a bar above its letter. Tapping it opens Profile. It runs in the widget extension's
 * own runtime: everything it uses comes in through its props, nothing from this file.
 */
function ThisWeek(props: ThisWeekProps, environment: WidgetEnvironment) {
  'widget';
  const mode = String(environment.widgetRenderingMode ?? 'fullColor');
  // Tinted and clear draw everything in one tint, so states differ by strength rather than colour.
  const tinted = mode.includes('accented') || mode.includes('vibrant');
  const primary = { type: 'hierarchical', style: 'primary' } as const;
  const secondary = { type: 'hierarchical', style: 'secondary' } as const;
  // The chart's height for the bars: 28 of Android's 36, to fit the smallest widget.
  const BARS = 28;

  // Each figure takes half the width, as on Android. Infinity can't cross JSON, so a large width stands in.
  const figure = (value: string, label: string, big: boolean) => (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[frame({ maxWidth: 1000, alignment: 'leading' }), accessibilityElement('combine')]}>
      <Text modifiers={[font({ size: big ? 34 : 26, weight: 'bold' }), foregroundStyle(primary), lineLimit(1)]}>
        {value}
      </Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary), lineLimit(1), minimumScaleFactor(0.7)]}>
        {label}
      </Text>
    </VStack>
  );

  const header = (count: string, streak: string, big: boolean) => (
    <HStack alignment="top" spacing={4}>
      {figure(count, 'This Week', big)}
      {figure(streak, 'Week Streak', big)}
    </HStack>
  );

  // The app's card surface, as on Android.
  const surface = containerBackground(environment.colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF', 'widget');

  const day = (d: ThisWeekProps['days'][number], i: number) => {
    const circle = d.trained
      ? background(tinted ? '#FFFFFF59' : props.fill, shapes.circle())
      : d.today
        ? strokeBorder({ content: secondary, shape: 'circle', style: { lineWidth: 1 } })
        : null;
    return (
      <VStack key={`day-${i}`} spacing={3}>
        {props.bars ? (
          <ZStack alignment="bottom" modifiers={[frame({ width: 18, height: BARS, alignment: 'bottom' })]}>
            {d.bar ? (
              <Capsule
                modifiers={[
                  foregroundStyle(d.today ? (tinted ? primary : props.fill) : secondary),
                  opacity(d.today ? 1 : tinted ? 0.4 : 0.55),
                  frame({ width: 8, height: Math.max(8, BARS * d.bar) }),
                ]}
              />
            ) : (
              <Spacer minLength={0} />
            )}
          </ZStack>
        ) : null}
        <Text
          modifiers={[
            font({ size: 11, weight: 'bold' }),
            foregroundStyle(d.trained ? (tinted ? primary : '#FFFFFF') : secondary),
            frame({ width: 18, height: 18 }),
            ...(circle ? [circle] : []),
          ]}>
          {d.letter}
        </Text>
      </VStack>
    );
  };

  const draw = () => {
    const columns = props.days.flatMap((d, i) =>
      i === 0 ? [day(d, i)] : [<Spacer key={`gap-${i}`} minLength={0} />, day(d, i)],
    );
    return (
      <VStack alignment="leading" spacing={4} modifiers={[surface, widgetURL('dailygoals://profile')]}>
        {/* Without the bars there's room to spare, so the figures take it. */}
        {header(String(props.count), String(props.streak), !props.bars)}
        {props.steps ? (
          <HStack alignment="firstTextBaseline" spacing={4} modifiers={[accessibilityElement('combine')]}>
            <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(primary), lineLimit(1)]}>
              {props.steps}
            </Text>
            <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary), lineLimit(1)]}>Steps</Text>
          </HStack>
        ) : null}
        <Spacer minLength={0} />
        <HStack
          alignment="bottom"
          spacing={0}
          modifiers={[accessibilityElement('ignore'), accessibilityLabel(props.label)]}>
          {columns}
        </HStack>
      </VStack>
    );
  };

  try {
    return draw();
  } catch {
    // What was stored won't draw: an empty week that still opens Profile, as on Android.
    return (
      <VStack alignment="leading" spacing={0} modifiers={[surface, widgetURL('dailygoals://profile')]}>
        {header('0', '0', true)}
        <Spacer minLength={0} />
      </VStack>
    );
  }
}

/** Before the app first writes: an empty week. */
const empty: ThisWeekProps = {
  count: 0,
  streak: 0,
  bars: false,
  days: weekdayNames('narrow').map((letter) => ({ letter, trained: false, today: false })),
  fill: accents.burgundy.light,
  label: 'No workouts this week',
};

export const thisWeek = createWidget<ThisWeekProps>('ThisWeek', ThisWeek, empty);
