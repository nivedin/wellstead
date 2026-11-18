import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  font,
  foregroundStyle,
  frame,
  labelsHidden,
  lineLimit,
  monospacedDigit,
  multilineTextAlignment,
  padding,
  progressViewStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type RestActivityProps = {
  /** When this rest began, in ms: where the bar starts full. */
  startsAt: number;
  /** When it ends, in ms. iOS counts down to it itself, with the app suspended too. */
  endsAt: number;
  /** The accent's shade for dark backgrounds: it always sits on `background`. */
  accent: string;
  /**
   * The Lock Screen card's colour, and its text's. Set rather than left to the system, as the
   * system's card can be dark while the colour scheme it reports is light.
   */
  background: string;
  text: string;
  /** Under "Rest", when known. */
  exercise?: string;
  /** Set as it ends while the app still runs; otherwise going stale at `endsAt` says the same. */
  over?: boolean;
};

/**
 * The rest countdown on the Lock Screen and in the Dynamic Island. It runs in the widget
 * extension's own runtime: everything it uses comes in through its props, nothing from this file.
 */
function RestActivity(props: RestActivityProps, environment: LiveActivityEnvironment) {
  'widget';
  const over = props.over === true || environment.isStale === true;
  const interval = { lower: new Date(Math.min(props.startsAt, props.endsAt)), upper: new Date(props.endsAt) };
  const { accent } = props;

  const title = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ textStyle: 'headline' }), foregroundStyle(props.text), lineLimit(1)]}>
        {over ? 'Rest over' : 'Rest'}
      </Text>
      {props.exercise ? (
        <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle('secondary'), lineLimit(1)]}>
          {props.exercise}
        </Text>
      ) : null}
    </VStack>
  );

  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={12}
        modifiers={[padding({ all: 16 }), activityBackgroundTint(props.background)]}>
        <HStack alignment="center" spacing={12}>
          <Image systemName={over ? 'checkmark.circle.fill' : 'timer'} size={22} color={accent} />
          {title}
          <Spacer />
          {over ? null : (
            <Text
              timerInterval={interval}
              countsDown
              modifiers={[
                font({ size: 40, weight: 'semibold' }),
                monospacedDigit(),
                foregroundStyle(accent),
                multilineTextAlignment('trailing'),
                frame({ maxWidth: 140, alignment: 'trailing' }),
              ]}
            />
          )}
        </HStack>
        {over ? null : (
          <ProgressView
            timerInterval={interval}
            countsDown
            modifiers={[progressViewStyle('linear'), tint(accent), labelsHidden()]}
          />
        )}
      </VStack>
    ),
    compactLeading: <Image systemName="timer" color={accent} />,
    compactTrailing: over ? (
      <Image systemName="checkmark" color={accent} />
    ) : (
      <Text
        timerInterval={interval}
        countsDown
        modifiers={[
          monospacedDigit(),
          foregroundStyle(accent),
          multilineTextAlignment('trailing'),
          frame({ width: 44, alignment: 'trailing' }),
        ]}
      />
    ),
    minimal: <Image systemName={over ? 'checkmark' : 'timer'} color={accent} />,
    expandedLeading: (
      <HStack spacing={8} modifiers={[padding({ leading: 4 })]}>
        <Image systemName={over ? 'checkmark.circle.fill' : 'timer'} color={accent} />
        <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1)]}>{over ? 'Rest over' : 'Rest'}</Text>
      </HStack>
    ),
    expandedTrailing: over ? null : (
      <Text
        timerInterval={interval}
        countsDown
        modifiers={[
          font({ size: 28, weight: 'semibold' }),
          monospacedDigit(),
          foregroundStyle(accent),
          multilineTextAlignment('trailing'),
          frame({ maxWidth: 100, alignment: 'trailing' }),
        ]}
      />
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 4 })]}>
        {props.exercise ? <Text modifiers={[foregroundStyle('secondary'), lineLimit(1)]}>{props.exercise}</Text> : null}
        {over ? null : (
          <ProgressView
            timerInterval={interval}
            countsDown
            modifiers={[progressViewStyle('linear'), tint(accent), labelsHidden()]}
          />
        )}
      </VStack>
    ),
  };
}

export const restActivity = createLiveActivity<RestActivityProps>('RestActivity', RestActivity);
