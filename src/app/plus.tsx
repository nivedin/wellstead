import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/confirm';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import {
  Eyebrow,
  Headline,
  ink,
  PlanPicker,
  PlusFeatures,
  PlusHero,
  PlusStory,
  SubscribeButton,
} from '@/components/plus';
import { radius, spacing, useColors } from '@/constants/theme';
import { ApiError, legal } from '@/lib/account';
import { fadeIn, riseIn } from '@/lib/motion';
import {
  buyPlus,
  closePlus,
  forgetPlusCaller,
  NotConfirmed,
  restorePlus,
  takePlusContext,
  type PlusContext,
} from '@/lib/plus';
import { plusProducts, type PlusProduct, type PlusStatus } from '@/lib/plus-protocol';
import { storeProducts, storeWords, type StoreProduct } from '@/lib/store';

const inUse = `This ${storeWords.account}’s Plus belongs to another Wellstead account. Sign in to that one to use it.`;

/** The two plans as the store sells them here; null when it can't say. */
async function loadPlans(): Promise<Record<PlusProduct, StoreProduct> | null> {
  try {
    const found = Object.fromEntries((await storeProducts(plusProducts)).map((p) => [p.id, p]));
    return plusProducts.every((id) => found[id]) ? (found as Record<PlusProduct, StoreProduct>) : null;
  } catch {
    return null;
  }
}

/** What each feature's button says, to carry on with it once Plus is bought. */
const carryOn = { program: 'Build', review: 'Suggest Changes', paste: 'Read Program' } as const;

/**
 * Wellstead Plus: what it adds, told around what the person was about to do, and the two plans. A one-way door once
 * bought: the welcome takes its place, and closing it goes back to the feature, unlocked.
 */
export default function PlusScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [context] = useState(takePlusContext);
  const [products, setProducts] = useState<Record<PlusProduct, StoreProduct> | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [chosen, setChosen] = useState<PlusProduct>('dailygoals.plus.yearly');
  const [busy, setBusy] = useState<'buying' | 'restoring' | null>(null);
  const [welcome, setWelcome] = useState<PlusStatus | null>(null);
  const [dock, setDock] = useState(0);
  const [confirm, confirmSheet] = useConfirm();
  const scrolled = useSharedValue(0);

  // Closed any way but its own buttons, nothing carries on.
  useEffect(() => forgetPlusCaller, []);

  const showPlans = (plans: Record<PlusProduct, StoreProduct> | null) => {
    if (plans) setProducts(plans);
    else setStoreFailed(true);
  };
  useEffect(() => {
    loadPlans().then(showPlans);
  }, []);
  const retry = () => {
    setStoreFailed(false);
    loadPlans().then(showPlans);
  };

  const say = (title: string) => confirm({ title, action: 'OK', destructive: false, cancel: false });

  const subscribe = async () => {
    if (!products) return;
    setBusy('buying');
    try {
      const bought = await buyPlus(chosen);
      if (bought.status === 'bought') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setWelcome(bought.plus);
      } else if (bought.status === 'pending') {
        await say('Waiting for approval. Plus turns on once the purchase is approved.');
      } else if (bought.status === 'unreachable') {
        await say('Couldn’t reach Wellstead. Check your connection and try again.');
      }
    } catch (error) {
      if (error instanceof NotConfirmed) {
        const reason = error.reason;
        await say(
          reason instanceof ApiError && reason.code === 'in_use'
            ? inUse
            : 'Your purchase went through, but Wellstead couldn’t confirm it yet. Tap Restore in a moment.',
        );
      } else {
        await say('Couldn’t complete the purchase. Try again.');
      }
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('restoring');
    try {
      const restored = await restorePlus();
      if (restored) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setWelcome(restored);
      } else {
        await say(`There’s no Plus subscription on this ${storeWords.account}.`);
      }
    } catch (error) {
      await say(error instanceof ApiError && error.code === 'in_use' ? inUse : 'Couldn’t restore. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const onScroll = useAnimatedScrollHandler((event) => {
    scrolled.set(event.contentOffset.y);
  });
  const cover = useAnimatedStyle(() => ({ opacity: interpolate(scrolled.get(), [0, 48], [0, 1], 'clamp') }));

  if (welcome) {
    return <Welcome status={welcome} context={context} onCarryOn={() => closePlus(true)} onDone={() => closePlus(false)} />;
  }

  const page = c.gradient.base;
  const plan = products?.[chosen];
  const general = context.from === 'settings';

  return (
    <View style={[styles.fill, { backgroundColor: page }]}>
      <StatusBar style="light" />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + (general ? 40 : 64),
          paddingBottom: dock + spacing.xl,
        }}>
        <View style={[styles.lights, { height: insets.top + (general ? 560 : 420) }]}>
          <GrainyGradient fadeTo={page} />
        </View>
        <PlusHero context={context} />
        <PlusStory skip={context.from === 'settings' ? undefined : context.from} />
      </Animated.ScrollView>

      {/* Solid behind Restore and close, then gone in 20 points. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cover,
          {
            height: insets.top + 64,
            experimental_backgroundImage: `linear-gradient(${page} ${((insets.top + 44) / (insets.top + 64)) * 100}%, ${page}00)`,
          },
          cover,
        ]}
      />
      <View style={[styles.bar, { top: insets.top + 6 }]}>
        <Pressable
          accessibilityRole="button"
          disabled={busy !== null}
          onPress={restore}
          hitSlop={12}
          style={({ pressed }) => ({ opacity: pressed || busy === 'restoring' ? 0.5 : 1 })}>
          <Text style={styles.restore}>{busy === 'restoring' ? 'Restoring…' : 'Restore'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          disabled={busy !== null}
          onPress={() => closePlus(false)}
          hitSlop={8}
          style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}>
          <Icon ios="xmark" android="close" size={15} weight="bold" color={ink.white} />
        </Pressable>
      </View>

      <View
        onLayout={(e) => setDock(e.nativeEvent.layout.height)}
        style={[
          styles.dock,
          {
            paddingBottom: insets.bottom + spacing.sm,
            experimental_backgroundImage: `linear-gradient(${page}00, ${page} 14%)`,
          },
        ]}>
        <PlanPicker products={products} chosen={chosen} onChoose={setChosen} disabled={busy !== null} />
        {storeFailed && <Text style={styles.failed}>Couldn’t reach {storeWords.store}.</Text>}
        <SubscribeButton
          title={storeFailed ? 'Try Again' : 'Subscribe'}
          busy={busy === 'buying'}
          onPress={storeFailed ? retry : subscribe}
        />
        <View style={styles.fine}>
          <Text style={styles.fineText}>
            {plan
              ? `Cancel anytime. Renews at ${plan.displayPrice} a ${chosen === 'dailygoals.plus.yearly' ? 'year' : 'month'}.`
              : ' '}
          </Text>
          <Text style={styles.fineText}>
            <Text accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(legal.terms)}>
              Terms of Use
            </Text>
            {'  ·  '}
            <Text accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(legal.privacy)}>
              Privacy Policy
            </Text>
          </Text>
        </View>
      </View>
      {confirmSheet}
    </View>
  );
}

/** Plus, bought or restored: what it gives now, never a count, and the way back to what the person was doing. */
function Welcome({
  status,
  context,
  onCarryOn,
  onDone,
}: {
  status: PlusStatus;
  context: PlusContext;
  onCarryOn: () => void;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const c = useColors();
  const until = status.plus
    ? new Date(status.plus.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const action = context.from === 'settings' ? null : carryOn[context.from];

  return (
    <View style={[styles.fill, { backgroundColor: c.gradient.base }]}>
      <StatusBar style="light" />
      <GrainyGradient deep />
      <View style={[styles.welcome, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.md }]}>
        {/* Scrolls only when a large text size makes it taller than the screen. */}
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.welcomeMiddle}
          alwaysBounceVertical={false}
          showsVerticalScrollIndicator={false}>
          <Animated.View entering={fadeIn(400)} style={styles.welcomeInner}>
            <Animated.View entering={riseIn(12, still).duration(500)} style={styles.tick}>
              <Icon ios="checkmark" android="check" size={30} weight="semibold" color={ink.white} />
            </Animated.View>
            <View style={styles.welcomeText}>
              <Eyebrow>Wellstead Plus</Eyebrow>
              <Headline text="Welcome to" accent="Plus." size={36} center />
            </View>
            <PlusFeatures />
            {until && (
              <Text style={styles.renews}>
                {status.plus?.renews ? 'Renews on' : 'Runs to'} {until}.
              </Text>
            )}
          </Animated.View>
        </ScrollView>
        <Animated.View entering={fadeIn(400).delay(200)} style={styles.welcomeButtons}>
          <SubscribeButton title={action ?? 'Done'} busy={false} onPress={action ? onCarryOn : onDone} />
          {action && (
            <Pressable accessibilityRole="button" onPress={onDone} hitSlop={8} style={styles.done}>
              {({ pressed }) => <Text style={[styles.doneText, { opacity: pressed ? 0.5 : 1 }]}>Done</Text>}
            </Pressable>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lights: { position: 'absolute', top: 0, left: 0, right: 0 },
  cover: { position: 'absolute', top: 0, left: 0, right: 0 },
  bar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restore: { color: 'rgba(255,255,255,0.8)', fontSize: 17 },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    gap: 12,
  },
  failed: { color: ink.soft, fontSize: 14, textAlign: 'center' },
  fine: { gap: 3, alignItems: 'center' },
  fineText: { color: ink.faint, fontSize: 12, textAlign: 'center' },
  link: { color: ink.soft },
  welcome: { flex: 1, paddingHorizontal: spacing.md },
  welcomeMiddle: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.lg },
  welcomeInner: { alignItems: 'center', gap: spacing.lg },
  tick: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  welcomeText: { alignItems: 'center', gap: 10, paddingHorizontal: spacing.md },
  renews: { color: ink.soft, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  welcomeButtons: { gap: 4 },
  done: { height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  doneText: { color: 'rgba(255,255,255,0.8)', fontSize: 17 },
});
