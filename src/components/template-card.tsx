import { useEffect, useEffectEvent, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { PressScale } from '@/components/press-scale';
import { CARD_RADIUS, CardFront, type Rect } from '@/components/template-deck';
import { spacing } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { getTemplatePreview, type TemplateSummary } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { formatSet, supersetLabels } from '@/lib/set-format';

type Props = {
  template: TemplateSummary | null;
  /** Where the card sat in the deck; it flies out from and back to here. */
  origin: Rect | null;
  /** The card's gradient, as it was in the deck. */
  background: string;
  open: boolean;
  /** Called when the user dismisses the card; set `open` to false in response. */
  onClose: () => void;
  /** Called once the card is gone. */
  onClosed: () => void;
  onStart: () => void;
  onEdit: () => void;
  /** A workout is already in progress. */
  startDisabled: boolean;
};

const flipIn = { damping: 20, stiffness: 170, mass: 1 };
const flipOut = { duration: 340, easing: Easing.inOut(Easing.cubic) };

/**
 * A template card pulled out of the deck and flipped over: the back lists what it contains,
 * with Start and Edit. Tapping outside or Android back flips it home; Start and Edit fade it away.
 */
export function TemplateCard({
  template,
  origin,
  background,
  open,
  onClose,
  onClosed,
  onStart,
  onEdit,
  startDisabled,
}: Props) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  // How it leaves: 'flip' back into the deck, or 'fade' because something else takes over.
  const [exit, setExit] = useState<'flip' | 'fade'>('flip');

  const preview = useQuery(
    (db) => (template ? getTemplatePreview(db, template.id) : Promise.resolve(null)),
    [template?.id],
  );
  const settings = useQuery(getSettings, []);

  const flip = useSharedValue(0);
  const fade = useSharedValue(1);

  const count = template?.exercise_names ? template.exercise_names.split(', ').length : 0;
  const target = (() => {
    const width = screenWidth - spacing.md * 2;
    const height = Math.min(screenHeight - insets.top - insets.bottom - spacing.xl * 2, 196 + count * 62);
    return {
      x: spacing.md,
      y: Math.max(insets.top + spacing.md, (screenHeight - height) / 2 - spacing.md),
      width,
      height: Math.max(height, origin?.height ?? 0),
    };
  })();
  const from = origin ?? target;

  const finish = useEffectEvent(() => {
    setMounted(false);
    setExit('flip');
    onClosed();
  });

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      fade.set(1);
      flip.set(reduceMotion ? 1 : withSpring(1, flipIn));
      return;
    }
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(finish);
    };
    if (exit === 'fade' || reduceMotion) fade.set(withTiming(0, { duration: 180 }, done));
    else flip.set(withTiming(0, flipOut, done));
  }, [open, mounted, exit, reduceMotion, flip, fade]);

  const frame = useAnimatedStyle(() => {
    const p = Math.min(Math.max(flip.get(), 0), 1);
    return {
      left: interpolate(p, [0, 1], [from.x, target.x]),
      top: interpolate(p, [0, 1], [from.y, target.y]),
      width: interpolate(p, [0, 1], [from.width, target.width]),
      height: interpolate(p, [0, 1], [from.height, target.height]),
      opacity: fade.get(),
    };
  });
  const lift = (p: number) => {
    'worklet';
    return 1 + 0.06 * Math.sin(Math.min(Math.max(p, 0), 1) * Math.PI);
  };
  const front = useAnimatedStyle(() => ({
    opacity: flip.get() < 0.5 ? 1 : 0,
    transform: [{ perspective: 1600 }, { rotateY: `${flip.get() * 180}deg` }, { scale: lift(flip.get()) }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: flip.get() >= 0.5 ? 1 : 0,
    transform: [{ perspective: 1600 }, { rotateY: `${flip.get() * 180 - 180}deg` }, { scale: lift(flip.get()) }],
  }));
  const backdrop = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(flip.get(), 0), 1) * fade.get(),
  }));

  if (!mounted || !template) return null;

  const labels = supersetLabels(preview?.exercises ?? []);
  const leave = (then: () => void) => {
    setExit('fade');
    then();
  };

  return (
    <Modal
      transparent
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
        <Pressable style={styles.fill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>

      <Animated.View style={[styles.frame, frame]} pointerEvents="box-none">
        <Animated.View pointerEvents="none" style={[styles.face, { experimental_backgroundImage: background }, front]}>
          <View style={{ width: from.width, height: from.height }}>
            <CardFront template={template} />
          </View>
        </Animated.View>

        <Animated.View style={[styles.face, { experimental_backgroundImage: background }, back]}>
          <Text style={styles.title} numberOfLines={2}>
            {template.name}
          </Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {preview?.exercises.map((e) => {
              const sets = settings ? e.sets.map((s) => formatSet(s, e.kind, settings.unit)).filter(Boolean) : [];
              return (
                <View key={e.id} style={styles.exercise}>
                  <Text style={styles.exerciseName} numberOfLines={1}>
                    {labels.has(e.id) && <Text style={styles.superset}>{labels.get(e.id)} </Text>}
                    {e.name}
                  </Text>
                  <Text style={styles.sets} numberOfLines={1}>
                    {sets.length > 0 ? sets.join('  ·  ') : `${e.sets.length} sets`}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.actions}>
            <PressScale
              disabled={startDisabled}
              onPress={() => leave(onStart)}
              style={[styles.start, startDisabled && styles.disabled]}>
              <Text style={styles.startTitle}>Start</Text>
            </PressScale>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => leave(onEdit)}
              style={({ pressed }) => [styles.edit, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={styles.editTitle}>Edit</Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  frame: { position: 'absolute' },
  face: {
    ...StyleSheet.absoluteFill,
    borderRadius: CARD_RADIUS,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backfaceVisibility: 'hidden',
    boxShadow: '0 30px 60px -20px rgba(0, 0, 0, 0.6)',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  list: { flex: 1 },
  listContent: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  exercise: { gap: 2 },
  exerciseName: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  superset: { color: '#FFC2CF' },
  sets: { color: 'rgba(255, 255, 255, 0.72)', fontSize: 15, fontVariant: ['tabular-nums'] },
  actions: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.xs },
  start: {
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  startTitle: { color: '#7E1838', fontSize: 17, fontWeight: '700' },
  edit: { height: 44, alignItems: 'center', justifyContent: 'center' },
  editTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});
