import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cubicBezier, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { BarPicture } from '@/components/bar/bar-picture';
import type { DayPlate } from '@/components/bar/bar-scene';
import { BrandMark } from '@/components/brand-mark';
import { Icon, type IconName } from '@/components/icon';
import { useRepeat } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { accents, type AccentId } from '@/constants/accents';
import { AccentProvider, useColors } from '@/constants/theme';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { GO, SIDE, type WeekFit } from '@/lib/onboarding/fit';

const ease = cubicBezier(0.23, 1, 0.32, 1);
/** How far a page's words follow the phone's text size: they're large to begin with. */
export const TEXT_SCALE = 1.2;

const fade = (shown: boolean, ms = 200) => ({ opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: ms }) as const;

/** A page's words and controls come up into place as it opens. */
export function Rises({ after = 0, children, style }: { after?: number; children: ReactNode; style?: object }) {
  const still = useReducedMotion();
  return (
    <Animated.View pointerEvents="box-none" entering={riseIn(8, still).delay(after).duration(340)} style={style}>
      {children}
    </Animated.View>
  );
}

export function Back({ top, shown, onPress }: { top: number; shown: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Animated.View pointerEvents={shown ? 'auto' : 'none'} style={[styles.back, { top }, fade(shown)]}>
      <PressScale accessibilityLabel="Back" scale={0.9} onPress={onPress} style={styles.backTouch}>
        <Icon ios="chevron.left" android="arrow_back" size={24} weight="semibold" color={paper.ink} />
      </PressScale>
    </Animated.View>
  );
}

/** A bar for each question, lit as far as this one. */
export function Bars({ top, count, at, shown }: { top: number; count: number; at: number; shown: boolean }) {
  const paper = usePaper();
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel="Questions"
      accessibilityValue={{ min: 1, max: count, now: at + 1 }}
      style={[styles.bars, { top }, fade(shown, 240)]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.bar, { backgroundColor: paper.off }]}>
          <Animated.View style={[styles.bar, { backgroundColor: paper.ink }, fade(i <= at, 300)]} />
        </View>
      ))}
    </Animated.View>
  );
}

/** The question, on one line however it's set, and what the answer comes to under it. `room` is what's beside it. */
export function Question({ top, room = 0, detail, children }: { top: number; room?: number; detail?: string; children: string }) {
  const paper = usePaper();
  return (
    <Rises style={[styles.question, { top, right: SIDE + room }]}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        maxFontSizeMultiplier={TEXT_SCALE}
        style={[styles.ask, { color: paper.ink }]}>
        {children}
      </Text>
      {detail && (
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.detail, { color: paper.dim }]}>
          {detail}
        </Text>
      )}
    </Rises>
  );
}

/** Two units to choose from, beside the question. */
export function Units<T extends string>({ top, options, value, onChange }: { top: number; options: readonly T[]; value: T; onChange: (value: T) => void }) {
  const paper = usePaper();
  return (
    <Rises style={[styles.units, { top }]}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Unit" style={styles.unitRow}>
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ checked: option === value }}
            onPress={() => {
              if (option === value) return;
              Haptics.selectionAsync();
              onChange(option);
            }}
            style={({ pressed }) => [styles.unit, pressed && styles.pressed]}>
            <Text allowFontScaling={false} style={[styles.unitName, option === value ? { color: paper.ink, fontWeight: '600' } : { color: paper.dim }]}>
              {option}
            </Text>
          </Pressable>
        ))}
      </View>
    </Rises>
  );
}

/** The phone's text size, as far as a page's words follow it. */
export const useTextScale = () => Math.min(TEXT_SCALE, Math.max(1, useWindowDimensions().fontScale));
/** One answer's height, with it. */
export const useRow = () => Math.round(48 * useTextScale());

export type Answer<T> = { value: T; title: string; note?: string };

/** The answers there are, as large type: the one chosen keeps its light, and the others give theirs up. */
export function Answers<T extends string>({ bottom, after, options, value, onChange }: { bottom: number; after: number; options: Answer<T>[]; value: T | null; onChange: (value: T) => void }) {
  const paper = usePaper();
  const row = useRow();
  return (
    <Rises after={after} style={[styles.answers, { bottom }]}>
      <View accessibilityRole="radiogroup">
        {options.map(({ value: own, title, note }) => {
          const chosen = own === value;
          return (
            <Pressable
              key={own}
              accessibilityRole="radio"
              accessibilityLabel={[title, chosen && note?.replace('\n', ' ')].filter(Boolean).join(', ')}
              accessibilityState={{ checked: chosen }}
              onPress={() => {
                if (chosen) return;
                Haptics.selectionAsync();
                onChange(own);
              }}
              style={({ pressed }) => [styles.answer, { height: row }, pressed && styles.pressed]}>
              <Animated.Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={TEXT_SCALE}
                style={[
                  styles.answerTitle,
                  { color: chosen ? paper.ink : value === null ? paper.dim : paper.faint, transitionProperty: 'color', transitionDuration: 200 },
                ]}>
                {title}
              </Animated.Text>
              <Animated.View style={[fade(chosen, 180), { transform: [{ scale: chosen || note ? 1 : 0.7 }], transitionProperty: ['opacity', 'transform'], transitionTimingFunction: ease }]}>
                {note ? (
                  <Text maxFontSizeMultiplier={1} style={[styles.note, { color: paper.dim }]}>
                    {note}
                  </Text>
                ) : (
                  <Icon ios="checkmark" android="check" size={24} weight="semibold" color={paper.ink} />
                )}
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
    </Rises>
  );
}

/** Each weekday, from Monday, in full and as short as it goes. */
const weekdays = Array.from({ length: 7 }, (_, i) => {
  const day = new Date(2024, 0, 1 + i);
  return { name: day.toLocaleDateString(undefined, { weekday: 'long' }), short: day.toLocaleDateString(undefined, { weekday: 'short' }) };
});

/** How large a day is written, and how close a workout's letters stand, a point of its size. */
const DAY = 17;
const CLOSE = -0.028;
/** How far under the middle of its line type stands, a point of its size. */
const STANDS = 0.35;

type WeekProps = {
  fit: WeekFit;
  /** Each day's workout, from Monday: null for a rest day. */
  week: (string | null)[];
  /** The day whose muscles are lit. */
  lit: number;
  onTurn: (day: number) => void;
};

/** The week, a row a day: its workout, or rest. A tap turns one into the other. */
export function Week({ fit: { top, row, name: size, day, end }, week, lit, onTurn }: WeekProps) {
  const paper = usePaper();
  const c = useColors();
  const small = DAY * useTextScale();
  return (
    <Rises style={[styles.week, { top, width: end + 12 }]}>
      {weekdays.map(({ name, short }, i) => {
        const workout = week[i];
        const said = workout ?? 'Rest';
        return (
          <Pressable
            key={name}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityValue={{ text: said }}
            accessibilityState={{ checked: workout !== null }}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onTurn(i);
            }}
            style={({ pressed }) => [styles.weekday, { height: row }, pressed && styles.pressed]}>
            <Animated.Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[
                styles.weekdayName,
                { width: day, fontSize: small, transform: [{ translateY: STANDS * (size - small) }], transitionProperty: 'color', transitionDuration: 200 },
                workout !== null && i === lit ? { color: c.accent, fontWeight: '600' } : { color: paper.dim },
              ]}>
              {short}
            </Animated.Text>
            <Animated.View key={said} entering={fadeIn(180).delay(60)} exiting={fadeOut(90)} style={[styles.workout, { left: SIDE + day }]}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[{ fontSize: size, letterSpacing: CLOSE * size }, workout === null ? { color: paper.dim } : { color: paper.ink, fontWeight: '700' }]}>
                {said}
              </Text>
            </Animated.View>
          </Pressable>
        );
      })}
    </Rises>
  );
}

const COLOR = 40;

/** One plate turning into another. */
function Plate({ size, off, on, chosen }: { size: number; off: DayPlate; on: DayPlate; chosen: boolean }) {
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, fade(!chosen, 220)]}>
        <BarPicture what={off} width={size} height={size} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, fade(chosen, 220)]}>
        <BarPicture what={on} width={size} height={size} />
      </Animated.View>
    </View>
  );
}

const colors = Object.keys(accents) as AccentId[];

/** The accents, each a plate in its own. */
export function Colors({ top, value, onChange }: { top: number; value: AccentId; onChange: (id: AccentId) => void }) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const size = Math.min(COLOR, Math.floor((width - 2 * SIDE - 4 * (colors.length - 1)) / colors.length));
  return (
    <Rises style={[styles.strip, { top }]}>
      {colors.map((id) => (
        <AccentProvider key={id} value={id}>
          <PressScale
            accessibilityRole="radio"
            accessibilityLabel={accents[id].name}
            accessibilityState={{ checked: id === value }}
            scale={0.92}
            hitSlop={{ top: 12, bottom: 12, left: 2, right: 2 }}
            onPress={() => {
              if (id === value) return;
              Haptics.selectionAsync();
              onChange(id);
            }}>
            <Plate size={size} chosen={id === value} off={{ day: 'plain', lit: false, dark: paper.dark }} on={{ day: 'done', lit: false, dark: paper.dark }} />
          </PressScale>
        </AccentProvider>
      ))}
    </Rises>
  );
}

const less: IconName = { ios: 'minus', android: 'remove' };
const more: IconName = { ios: 'plus', android: 'add' };

/** A daily goal as type, and a step down or up beside it. */
export function Daily({ name, figure, unit, onLess, onMore }: { name: string; figure: string; unit?: string; onLess: () => void; onMore: () => void }) {
  const paper = usePaper();
  return (
    <View style={styles.daily}>
      <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.dailyName, { color: paper.dim }]}>
        {name}
      </Text>
      <Text allowFontScaling={false} numberOfLines={1} accessibilityLabel={`${name}, ${figure} ${unit ?? ''}`} style={[styles.figure, { color: paper.ink }]}>
        {figure}
        {unit && <Text style={[styles.figureUnit, { color: paper.dim }]}>{` ${unit}`}</Text>}
      </Text>
      <View style={styles.pair}>
        <Small icon={less} label={`Less ${name}`} onStep={onLess} />
        <Small icon={more} label={`More ${name}`} onStep={onMore} />
      </View>
    </View>
  );
}

function Small({ icon, label, onStep }: { icon: IconName; label: string; onStep: () => void }) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  return (
    <PressScale accessibilityLabel={label} scale={0.94} pressed={pressed} {...useRepeat(onStep)} style={[styles.small, { backgroundColor: paper.quiet }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.lit, { backgroundColor: paper.press }, lit]} />
      <Icon {...icon} size={22} weight="medium" color={paper.ink} />
    </PressScale>
  );
}

/** The other thing to do, beside the main button. */
export function Other({ title, disabled, onPress }: { title: string; disabled?: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale disabled={disabled} accessibilityState={{ disabled }} onPress={onPress} style={[styles.other, { backgroundColor: paper.hush }, disabled && styles.cannot]}>
      <Text maxFontSizeMultiplier={TEXT_SCALE} numberOfLines={1} style={[styles.otherTitle, { color: paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

/** The question at night as it will come: the app's own mark, what it's about, and what it asks. */
export function Bell({ grams }: { grams: number }) {
  const { dark } = usePaper();
  const ink = dark ? '#FFFFFF' : '#131316';
  return (
    <View
      accessible
      style={[
        styles.bell,
        dark
          ? { backgroundColor: 'rgba(52, 52, 57, 0.94)', boxShadow: 'inset 0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 18px 50px rgba(0, 0, 0, 0.4)' }
          : { backgroundColor: 'rgba(255, 255, 255, 0.94)', boxShadow: 'inset 0 0 0 0.5px rgba(60, 60, 67, 0.12), 0 18px 50px rgba(20, 20, 40, 0.16)' },
      ]}>
      <View style={styles.bellMark}>
        <BrandMark size={27} color="#FFFFFF" />
      </View>
      <View style={styles.bellWords}>
        <View style={styles.bellTop}>
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.bellTitle, { color: ink }]}>
            Protein
          </Text>
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.bellNow, { color: ink }]}>
            now
          </Text>
        </View>
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.bellText, { color: ink }]}>
          Did you reach {grams} g today?
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  cannot: { opacity: 0.3 },
  back: { position: 'absolute', left: 8 },
  backTouch: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bars: { position: 'absolute', left: 66, right: 66, height: 4, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  question: { position: 'absolute', left: SIDE },
  ask: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.73 },
  detail: { marginTop: 3, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  units: { position: 'absolute', right: 8 },
  unitRow: { flexDirection: 'row' },
  unit: { minWidth: 36, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  unitName: { fontSize: 17, letterSpacing: -0.2 },
  answers: { position: 'absolute', left: SIDE, right: SIDE },
  answer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  answerTitle: { flexShrink: 1, fontSize: 28, fontWeight: '700', letterSpacing: -0.78 },
  note: { fontSize: 15, lineHeight: 19, letterSpacing: -0.08, textAlign: 'right' },
  week: { position: 'absolute', left: 0 },
  weekday: { justifyContent: 'center', paddingLeft: SIDE },
  weekdayName: { letterSpacing: -0.2 },
  workout: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  strip: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row', justifyContent: 'space-between' },
  daily: { height: 112 },
  dailyName: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  figure: { marginTop: 2, fontSize: 64, lineHeight: 74, fontWeight: '700', letterSpacing: -2.9, fontVariant: ['tabular-nums'] },
  figureUnit: { fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  pair: { position: 'absolute', right: 0, top: 34, flexDirection: 'row', gap: 8 },
  small: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  lit: { borderRadius: 26 },
  other: {
    minWidth: 116,
    height: GO,
    paddingHorizontal: 22,
    borderRadius: GO / 2,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otherTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.28 },
  bell: { flexDirection: 'row', gap: 11, paddingVertical: 13, paddingLeft: 13, paddingRight: 16, borderRadius: 24, borderCurve: 'continuous' },
  bellMark: { width: 38, height: 38, borderRadius: 9.5, borderCurve: 'continuous', backgroundColor: '#0B0B0C', alignItems: 'center', justifyContent: 'center' },
  bellWords: { flex: 1 },
  bellTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  bellTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  bellNow: { fontSize: 14, opacity: 0.6 },
  bellText: { fontSize: 16, lineHeight: 21 },
});
