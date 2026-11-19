import { HStack, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  padding,
  shapes,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

// Relative, not `@/`: the build bundles this file on its own for the widget gallery, and only
// relative imports reach that bundle.
import { accents } from '../constants/accents';
import type { UpNextProps } from '../lib/widget-timeline';

/**
 * The workout to do next, on the accent gradient; tapping it opens `url`. It runs in the widget
 * extension's own runtime: everything it uses comes in through its props, nothing from this file.
 */
function UpNext(props: UpNextProps, environment: WidgetEnvironment) {
  'widget';
  const mode = String(environment.widgetRenderingMode ?? 'fullColor');
  // Tinted and clear: the system takes the background away and draws everything in one tint.
  const tinted = mode.includes('accented') || mode.includes('vibrant');
  const margins = environment.widgetContentMargins ?? { top: 16, bottom: 16, leading: 16, trailing: 16 };
  const white = (alpha: string) => `#FFFFFF${alpha}`;

  const glow = (color: string, alpha: string, x: number, y: number, radius: number) => (
    <Rectangle
      modifiers={[
        foregroundStyle({
          type: 'radialGradient',
          colors: [`${color}${alpha}`, `${color}00`],
          center: { x, y },
          startRadius: 0,
          endRadius: radius,
        }),
      ]}
    />
  );

  const draw = (p: UpNextProps) => (
    <ZStack modifiers={[containerBackground(p.colors.base, 'widget'), widgetURL(p.url)]}>
      {tinted ? null : glow(p.colors.left, 'FF', 0, 0.7, 270)}
      {/* Held back from full: the light accents' right glow is pale enough to wash out the text over it. */}
      {tinted ? null : glow(p.colors.right, 'B3', 1, 0.4, 234)}
      {tinted ? null : glow(p.colors.low, '59', 0.55, 1.35, 180)}
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[
          padding({ top: margins.top, bottom: margins.bottom, leading: margins.leading, trailing: margins.trailing }),
        ]}>
        {p.label ? (
          <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(white('D9')), lineLimit(1)]}>
            {p.label}
          </Text>
        ) : null}
        <Text
          modifiers={[
            font({ size: 22, weight: 'bold' }),
            foregroundStyle('#FFFFFF'),
            lineLimit(1),
            minimumScaleFactor(0.8),
          ]}>
          {p.name}
        </Text>
        {p.exercises ? (
          <Text modifiers={[font({ size: 15 }), foregroundStyle(white('D9')), lineLimit(1)]}>{p.exercises}</Text>
        ) : null}
        <Spacer minLength={8} />
        <HStack alignment="center" spacing={0}>
          {p.reason ? (
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(white('E6')), lineLimit(2)]}>
              {p.reason}
            </Text>
          ) : null}
          <Spacer minLength={12} />
          <Text
            modifiers={[
              font({ size: 16, weight: 'semibold' }),
              foregroundStyle(tinted ? '#FFFFFF' : p.colors.fill),
              lineLimit(1),
              padding({ horizontal: 20 }),
              frame({ height: 36 }),
              // White on white is lost once tinted: the pill steps back and its word comes forward.
              background(tinted ? white('40') : '#FFFFFF', shapes.capsule()),
            ]}>
            {p.action}
          </Text>
        </HStack>
      </VStack>
    </ZStack>
  );

  try {
    return draw(props);
  } catch {
    // What was stored won't draw: the app's name on the card surface This Week uses, and a way into
    // the app to write it again.
    return (
      <VStack
        alignment="leading"
        modifiers={[
          padding({ top: margins.top, bottom: margins.bottom, leading: margins.leading, trailing: margins.trailing }),
          containerBackground(environment.colorScheme === 'dark' ? '#1C1C1E' : '#FFFFFF', 'widget'),
          widgetURL('dailygoals://'),
        ]}>
        <HStack spacing={0}>
          <Text
            modifiers={[
              font({ size: 22, weight: 'bold' }),
              foregroundStyle({ type: 'hierarchical', style: 'primary' }),
            ]}>
            Wellstead
          </Text>
          <Spacer minLength={0} />
        </HStack>
        <Spacer minLength={0} />
      </VStack>
    );
  }
}

/** Before the app first writes: its name and a way in, in the default accent. */
const empty: UpNextProps = {
  name: 'Wellstead',
  action: 'Open',
  url: 'dailygoals://',
  colors: { fill: accents.burgundy.light, ...accents.burgundy.gradient },
};

export const upNext = createWidget<UpNextProps>('UpNext', UpNext, empty);
