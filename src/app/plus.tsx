import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import {
  BuyButton,
  Headline,
  headlineLine,
  ink,
  PlanPicker,
  planTerms,
  planTitle,
  plusHeadline,
  PlusStory,
  type StoreProducts,
} from '@/components/plus';
import { LIFTER, PlusLifter } from '@/components/plus-lifter';
import { WhiteStatusBar } from '@/components/white-status-bar';
import { spacing } from '@/constants/theme';
import { ApiError, legal } from '@/lib/account';
import { fadeIn } from '@/lib/motion';
import {
  buyPlus,
  closePlus,
  forgetPlusCaller,
  NotConfirmed,
  recheckPlus,
  restorePlus,
  takePlusContext,
  usePlus,
} from '@/lib/plus';
import { LIFETIME, plusProducts, type PlusProduct, type PlusStatus } from '@/lib/plus-protocol';
import { manageSubscriptions, storeName, storeProducts, storeWords } from '@/lib/store';

const inUse = `This ${storeWords.account}’s Plus belongs to another Wellstead account. Sign in to that one to use it.`;

/** What the store sells here; null when it can't say, or sells none of the plans `offered`. */
async function loadPlans(offered: PlusProduct[]): Promise<StoreProducts | null> {
  try {
    const found: StoreProducts = Object.fromEntries((await storeProducts(plusProducts)).map((p) => [p.id, p]));
    return offered.some((id) => found[id]) ? found : null;
  } catch {
    return null;
  }
}

/** What each feature's button says, to carry on with it once Plus is bought. */
const carryOn = {
  program: 'Build',
  review: 'Suggest Changes',
  paste: 'Read Program',
  photo: 'Read Photo',
  workout: 'AI Review',
} as const;

/** Restore, Terms and Privacy, the line above them, the button and the space around it. */
const DOCK = 20 + 56 + 11 + 17 + 44;
/** Between the plans' rows. */
const GAP = 8;

/**
 * Where everything stands so the plans and the button fit the first screen: what the words and the rows leave is the
 * lifter's, down to the smallest phone.
 */
function useLayout(rows: number, sub: boolean) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const small = height < 740;
  const rowHeight = small ? 50 : 58;
  const size = small ? 30 : Math.round(38 * Math.min(1, width / LIFTER.width));
  const withSub = sub && !small;
  const words = 2 * headlineLine(size) + (withSub ? 51 : small ? 16 : 37);
  // Restore and the rest have room of their own above the home indicator.
  const bottom = Math.max(insets.bottom - 10, 0);
  const free = height - DOCK - bottom - rows * rowHeight - (rows - 1) * GAP - words - (small ? 5 : 18);
  const { lifter, top } = lifterIn(free, width, insets.top);
  return { width, insets, rowHeight, size, withSub, bottom, lifter, top: Math.min(free, top) };
}

/** The lifter's width and place in the `free` points above the words, and where the words begin under it. */
function lifterIn(free: number, width: number, inset: number) {
  // The plates reach up to 55 points down the picture, and the words begin 24 above its foot, where it has faded.
  const scale = Math.min(width / LIFTER.width, Math.max((free + 24 - inset - 4) / (LIFTER.height - 55), 0.4));
  const y = inset + 4 - 55 * scale;
  return { lifter: { width: LIFTER.width * scale, y }, top: y + LIFTER.height * scale - 24 };
}

/**
 * Wellstead Plus: the plans under the lifter, whose bar rises with them, then what Plus adds. For someone on a plan
 * already, only Lifetime. A one-way door once bought: the welcome takes its place, and closing it goes back to the
 * feature, unlocked.
 */
export default function PlusScreen() {
  const status = usePlus();
  const [context] = useState(takePlusContext);
  // As it opened: buying changes it, before the welcome is there.
  const [offered] = useState<PlusProduct[]>(() => (status?.plus ? [LIFETIME] : [...plusProducts]));
  const [products, setProducts] = useState<StoreProducts | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const [picked, setPicked] = useState<PlusProduct>(LIFETIME);
  const [busy, setBusy] = useState<'buying' | 'restoring' | null>(null);
  const [welcome, setWelcome] = useState<PlusStatus | null>(null);
  const [dock, setDock] = useState(0);
  const [confirm, confirmSheet] = useConfirm();
  const scrolled = useSharedValue(0);

  // Those the store doesn't sell here go once it has said so.
  const plans = products ? offered.filter((id) => products[id]) : offered;
  const chosen = plans.includes(picked) ? picked : (plans[0] ?? picked);
  const general = context.from === 'settings';
  const { width, insets, rowHeight, size, withSub, bottom, lifter, top } = useLayout(plans.length, general);

  // Closed any way but its own buttons, nothing carries on.
  useEffect(() => forgetPlusCaller, []);

  const [tries, setTries] = useState(0);
  useEffect(() => {
    loadPlans(offered).then((found) => {
      setProducts(found);
      setStoreFailed(found === null);
    });
  }, [offered, tries]);
  const retry = () => {
    setStoreFailed(false);
    setTries((n) => n + 1);
  };

  const say = (title: string) => confirm({ title, action: 'OK', destructive: false, cancel: false });

  const buy = async () => {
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
        await say(`There’s no Plus on this ${storeWords.account}.`);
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
    return (
      <Welcome
        bought={welcome}
        products={products}
        action={general ? null : carryOn[context.from as keyof typeof carryOn]}
        onCarryOn={() => closePlus(true)}
        onDone={() => closePlus(false)}
      />
    );
  }

  const price = products?.[chosen]?.displayPrice;

  return (
    <View style={styles.page}>
      <WhiteStatusBar />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: top, paddingBottom: dock + spacing.xl }}>
        <View style={[styles.lifter, { top: lifter.y }]}>
          <PlusLifter plan={chosen} width={lifter.width} across={width} opens />
        </View>
        <View style={[styles.words, { paddingBottom: withSub ? 20 : rowHeight === 50 ? 16 : 37 }]}>
          <Headline {...plusHeadline(context)} size={size} />
          {withSub && <Text style={styles.sub}>A program built for you, reviewed every week.</Text>}
        </View>
        <PlanPicker
          plans={plans}
          products={products}
          chosen={chosen}
          onChoose={(plan) => {
            if (plan === chosen) return;
            Haptics.selectionAsync();
            setPicked(plan);
          }}
          rowHeight={rowHeight}
          disabled={busy !== null}
        />
        <PlusStory skip={context.from === 'settings' ? undefined : context.from} />
      </Animated.ScrollView>

      {/* Solid behind the clock and the close button, then gone in 16 points. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cover,
          {
            height: insets.top + 74,
            experimental_backgroundImage: `linear-gradient(#000000 ${((insets.top + 58) / (insets.top + 74)) * 100}%, #00000000)`,
          },
          cover,
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        disabled={busy !== null}
        onPress={() => closePlus(false)}
        style={({ pressed }) => [styles.close, { top: insets.top + 7, opacity: pressed ? 0.6 : 1 }]}>
        <Icon ios="xmark" android="close" size={16} weight="bold" color={ink.white} />
      </Pressable>

      <View
        pointerEvents="box-none"
        onLayout={(e) => setDock(e.nativeEvent.layout.height)}
        style={[styles.dock, { paddingBottom: bottom }]}>
        <BuyButton
          title={storeFailed ? 'Try Again' : chosen === LIFETIME ? 'Buy Lifetime' : 'Subscribe'}
          price={price}
          busy={busy === 'buying'}
          disabled={busy !== null}
          onPress={storeFailed ? retry : buy}
        />
        <Text style={styles.terms} maxFontSizeMultiplier={1.4}>
          {storeFailed ? `Couldn’t reach ${storeWords.store}.` : price ? planTerms(chosen, price) : ' '}
        </Text>
        <View style={styles.links}>
          <DockLink
            title={busy === 'restoring' ? 'Restoring…' : 'Restore'}
            onPress={restore}
            disabled={busy !== null}
            button
          />
          <DockLink title="Terms" onPress={() => Linking.openURL(legal.terms)} />
          <DockLink title="Privacy" onPress={() => Linking.openURL(legal.privacy)} />
        </View>
      </View>
      {confirmSheet}
    </View>
  );
}

function DockLink({
  title,
  onPress,
  disabled,
  button = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  button?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={button ? 'button' : 'link'}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.5 : 1 }]}>
      <Text style={styles.linkText} maxFontSizeMultiplier={1.4}>{title}</Text>
    </Pressable>
  );
}

const longDay = (at: number, year: boolean) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) });

/**
 * Plus, bought or restored: the bar where it was lifted to, and the way back to what the person was doing. With
 * Lifetime, a plan that still renews is said first, with the way to cancel it, as the store never does it itself.
 */
function Welcome({
  bought,
  products,
  action,
  onCarryOn,
  onDone,
}: {
  bought: PlusStatus;
  products: StoreProducts | null;
  /** What carrying on is called, if there's something to carry on with. */
  action: string | null;
  onCarryOn: () => void;
  onDone: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // As the server says now: cancelled in the store's own page, the plan is gone from here on coming back.
  const { plus, renewing } = usePlus() ?? bought;
  const product = plus?.product ?? LIFETIME;
  const forLife = product === LIFETIME;
  const here = renewing?.store === storeName;
  const { lifter, top } = lifterIn(height * 0.47, width, insets.top);
  const carry = action ? { title: action, onPress: onCarryOn } : { title: 'Done', onPress: onDone };

  const cancel = async () => {
    if (!renewing) return;
    await manageSubscriptions(renewing.product).catch(() => {});
    await recheckPlus();
  };

  return (
    <View style={styles.page}>
      <WhiteStatusBar />
      {/* Scrolls only when a large text size makes it taller than the screen. */}
      <ScrollView
        style={styles.fill}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: top, paddingBottom: spacing.lg }}>
        <View style={[styles.lifter, { top: lifter.y }]}>
          <PlusLifter plan={product} width={lifter.width} across={width} />
        </View>
        <Animated.View entering={fadeIn(400)} style={styles.welcome}>
          <View style={styles.welcomeWords}>
            <Headline text={forLife ? 'Plus, for' : 'Welcome to'} accent={forLife ? 'life.' : 'Plus.'} size={44} />
            {plus && !forLife && (
              <Text style={styles.sub}>
                {plus.renews ? 'Renews on' : 'Runs to'} {longDay(plus.until, true)}.
              </Text>
            )}
          </View>
          {renewing && (
            <View style={styles.renewing} accessible>
              <Text style={styles.renewingTitle}>Your {planTitle(renewing.product)} plan still renews</Text>
              <Text style={styles.renewingLine}>
                {[
                  here && products?.[renewing.product]?.displayPrice,
                  `on ${longDay(renewing.until, renewing.product === 'dailygoals.plus.yearly')}`,
                  !here && `in ${renewing.store === 'google' ? 'Google Play' : 'the App Store'}`,
                ]
                  .filter(Boolean)
                  .join(' ')
                  .replace(/^on/, 'On')}
              </Text>
            </View>
          )}
        </Animated.View>
      </ScrollView>
      <Animated.View
        entering={fadeIn(400).delay(200)}
        style={[styles.welcomeButtons, { paddingBottom: insets.bottom + spacing.sm }]}>
        {renewing && here ? (
          <>
            <BuyButton title={`Cancel ${planTitle(renewing.product)}`} onPress={cancel} />
            <QuietButton {...carry} />
          </>
        ) : (
          <>
            <BuyButton {...carry} />
            {action && <QuietButton title="Done" onPress={onDone} />}
          </>
        )}
      </Animated.View>
    </View>
  );
}

function QuietButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quiet, { opacity: pressed ? 0.5 : 1 }]}>
      <Text style={styles.quietText}>{title}</Text>
    </Pressable>
  );
}

const grey = '#A1A1A8';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flex: 1, backgroundColor: '#000000' },
  lifter: { position: 'absolute', left: 0 },
  words: { paddingHorizontal: spacing.lg },
  sub: { color: grey, fontSize: 17, lineHeight: 23, marginTop: 8 },
  cover: { position: 'absolute', top: 0, left: 0, right: 0 },
  close: {
    position: 'absolute',
    left: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(44,44,47,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingTop: 20,
    experimental_backgroundImage: 'linear-gradient(#00000000, #000000 20px)',
  },
  terms: { color: grey, fontSize: 13, lineHeight: 17, textAlign: 'center', marginTop: 11 },
  links: { flexDirection: 'row', justifyContent: 'center' },
  link: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  linkText: { color: grey, fontSize: 13 },
  welcome: { gap: spacing.lg },
  welcomeWords: { paddingHorizontal: spacing.lg },
  renewing: {
    marginHorizontal: spacing.md,
    paddingHorizontal: 18,
    paddingVertical: spacing.md,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(36,36,39,0.92)',
    gap: 2,
  },
  renewingTitle: { color: ink.white, fontSize: 17, lineHeight: 22, fontWeight: '600' },
  renewingLine: { color: grey, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  welcomeButtons: { paddingHorizontal: spacing.md, gap: 4 },
  quiet: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  quietText: { color: grey, fontSize: 17 },
});
