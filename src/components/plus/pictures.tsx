import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { weekdays } from '@/components/onboarding/pages/days';
import { usePaper } from '@/components/one/paper';
import { useNightAccent } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import type { Page } from '@/lib/onboarding/layout';
import type { Spot } from '@/lib/onboarding/pieces';
import { ACROSS, pictures } from '@/lib/onboarding/plus';
import type { AiKind } from '@/lib/plus-protocol';

const settles = cubicBezier(0.2, 0, 0, 1);
/** What's there or isn't, over so long and after so long, in ms. */
const fade = (shown: boolean, ms: number, after = 0) =>
  ({ opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: ms, transitionDelay: after }) as const;

type Props = {
  page: Page;
  /** Where the pieces are. */
  spot: Spot;
  /** Which of the five is shown, and whether it has done what it does yet. */
  feature: AiKind;
  acts: boolean;
  /** The days they train, 0 for Monday. */
  days: readonly number[];
};

/** The words among the pieces of each of Plus's pictures. They're only to look at: the names under them say what each does. */
export function Pictures({ page, spot, feature, acts, days }: Props) {
  const paper = usePaper();
  const { text: accent } = useNightAccent();
  const still = useReducedMotion();
  const { x, y, k } = spot;
  const across = page.wide / ACROSS;
  /** Where something drawn so far from the picture's middle is on this screen, and type drawn so large. */
  const at = (dx: number, dy: number) => ({ left: x + dx * across, top: y + dy * k });
  const type = (size: number, line: number, spaced = 0): TextStyle => ({ fontSize: size * k, lineHeight: line * k, letterSpacing: spaced * size * k });
  const picture = (kind: AiKind, children: ReactNode) => (
    <Animated.View key={kind} style={[StyleSheet.absoluteFill, kind === feature ? fade(true, 400, 300) : fade(false, 200)]}>
      {children}
    </Animated.View>
  );
  /** Whether a picture has got to where its feature has done what it does. */
  const done = (kind: AiKind) => kind === feature && acts;

  const { program, workout, photo, review, paste } = pictures;
  const day = ACROSS / 7;
  const said = done('workout');
  return (
    <Animated.View
      entering={fadeIn(400)}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      {picture(
        'program',
        weekdays.map(({ name, letter }, i) => (
          <Text
            key={name}
            allowFontScaling={false}
            style={[
              styles.placed,
              styles.middle,
              styles.strong,
              type(13, 18),
              at(day * (i - 3.5), program.letters),
              { width: day * across, color: days.includes(i) ? paper.ink : 'rgba(255, 255, 255, 0.35)' },
            ]}>
            {letter}
          </Text>
        )),
      )}
      {picture(
        'workout',
        <>
          <Animated.Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              styles.placed,
              styles.heavy,
              type(26, 32, -0.028),
              at(-ACROSS / 2, workout.said.top),
              { color: paper.ink, opacity: said ? 1 : 0, transform: [{ translateY: said || still ? 0 : 8 }] },
              { transitionProperty: ['opacity', 'transform'], transitionDuration: 450, transitionDelay: said ? 200 : 0, transitionTimingFunction: settles },
            ]}>
            {workout.said.text}
          </Animated.Text>
          <Animated.Text
            allowFontScaling={false}
            style={[styles.placed, styles.middle, styles.strong, type(13, 18), at(workout.label.x - 40, workout.label.top), { width: 80 * across, color: paper.ink }, fade(said, 400)]}>
            {workout.label.text}
          </Animated.Text>
        </>,
      )}
      {picture(
        'photo',
        photo.board.map(({ name, sets, reps, tilt, x: aside }, i) => (
          <View key={name}>
            <Animated.Text
              allowFontScaling={false}
              style={[
                styles.placed,
                styles.middle,
                styles.board,
                type(22, 28),
                { left: 0, right: 0, top: y + (photo.written.top + i * photo.written.step) * k },
                { transform: [{ rotate: `${tilt}deg` }, { translateX: aside * k }] },
                fade(!done('photo'), 250),
              ]}>
              {`${name}  ${sets} × ${reps}`}
            </Animated.Text>
            <Animated.View
              style={[
                styles.placed,
                styles.row,
                at(-photo.rows.x, photo.rows.top + i * photo.rows.step),
                { width: 2 * photo.rows.x * across, height: photo.rows.tall * k },
                fade(done('photo'), 350, done('photo') ? 300 : 0),
              ]}>
              <Text allowFontScaling={false} style={[styles.strong, type(19, 26, -0.018), { color: paper.ink }]}>
                {name}
              </Text>
              <Text allowFontScaling={false} style={[styles.sets, type(16, 26), { color: paper.dim }]}>{`${sets} × ${reps}`}</Text>
            </Animated.View>
          </View>
        )),
      )}
      {picture(
        'review',
        <>
          {review.rows.map(({ name }, i) => (
            <Animated.Text
              key={name}
              allowFontScaling={false}
              style={[
                styles.placed,
                styles.strong,
                type(16, 30),
                at(-ACROSS / 2, review.top + (i - 0.5) * review.step),
                { color: done('review') && i !== review.short ? 'rgba(255, 255, 255, 0.5)' : paper.ink },
                { transitionProperty: 'color', transitionDuration: 400 },
              ]}>
              {name}
            </Animated.Text>
          ))}
          <Animated.Text
            allowFontScaling={false}
            style={[
              styles.placed,
              styles.strong,
              type(16, 30),
              at(review.said.x, review.top + (review.short - 0.5) * review.step),
              { color: accent },
              fade(done('review'), 300, done('review') ? 350 : 0),
            ]}>
            {review.said.text}
          </Animated.Text>
        </>,
      )}
      {picture(
        'paste',
        <>
          <Animated.Text
            allowFontScaling={false}
            style={[styles.placed, styles.typed, { fontSize: paste.type.size * k, lineHeight: paste.type.line * k }, at(-ACROSS / 2, paste.type.top), fade(!done('paste'), 300)]}>
            {paste.text.join('\n')}
          </Animated.Text>
          {paste.days.map(({ x: from, name }) => (
            <Animated.Text
              key={name}
              allowFontScaling={false}
              style={[styles.placed, styles.strong, type(16, 22), at(from, paste.names), { color: paper.ink }, fade(done('paste'), 400, done('paste') ? 200 : 0)]}>
              {name}
            </Animated.Text>
          ))}
        </>,
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  placed: { position: 'absolute' },
  middle: { textAlign: 'center' },
  strong: { fontWeight: '600' },
  heavy: { fontWeight: '700' },
  board: { color: 'rgba(255, 255, 255, 0.72)', fontWeight: '700', fontStyle: 'italic', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sets: { fontWeight: '500', fontVariant: ['tabular-nums'] },
  typed: { color: 'rgba(255, 255, 255, 0.69)', fontFamily: process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace' },
});
