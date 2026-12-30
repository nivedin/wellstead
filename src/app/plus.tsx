import { router } from 'expo-router';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { Icon } from '@/components/icon';
import { Foot } from '@/components/onboarding/foot';
import { Ask, Leaf, TEXT_SCALE } from '@/components/onboarding/leaf';
import { PiecesView } from '@/components/onboarding/stage/pieces-view';
import { useRun } from '@/components/onboarding/use-run';
import { Night } from '@/components/one/paper';
import { Compare } from '@/components/plus/compare';
import { Offer } from '@/components/plus/offer';
import type { Why } from '@/components/plus/sign-in';
import { useReel, type Shown } from '@/components/plus/use-reel';
import { useShop } from '@/components/plus/use-shop';
import { Yours } from '@/components/plus/yours';
import { PressScale } from '@/components/press-scale';
import { covers } from '@/components/tabs/seen';
import { WhiteStatusBar } from '@/components/white-status-bar';
import { getSchedule } from '@/db/schedule';
import type { Settings } from '@/db/settings';
import { useQuery, useSettings } from '@/db/use-query';
import { getLastWorkout } from '@/db/workouts';
import { newFacts } from '@/lib/onboarding/facts';
import { pageOf, spotOf } from '@/lib/onboarding/layout';
import { plain } from '@/lib/onboarding/pieces';
import { yours } from '@/lib/onboarding/plus';
import { paints, showOf, turnedOf } from '@/lib/onboarding/show';
import { closePlus, forgetPlusCaller, recheckPlus, takePlusContext, type PlusContext } from '@/lib/plus';
import { LIFETIME, type AiKind } from '@/lib/plus-protocol';
import { planTitle, plusFeatures } from '@/lib/plus-words';
import { manageSubscriptions, storeName } from '@/lib/store';

/** What each feature's button says, to carry on with it once Plus is theirs. */
const carryOn: Record<AiKind, string> = {
  program: 'Build',
  review: 'Suggest Changes',
  paste: 'Read Program',
  photo: 'Read Photo',
  workout: 'AI Review',
};

/** The days shown for someone who has no week yet, and any number of them as far apart as they go. */
const USUAL = 4;
const spread = (count: number) => Array.from({ length: count }, (_, i) => Math.floor((i * 7) / count));

/** Always by night, and without a number, which the onboarding's pages have. */
const BLACK = plain('#000000');
const look = { splash: BLACK, today: BLACK };
const NO_NUMBER = { x: 0, foot: 0, size: 1, text: 1 };

/**
 * Wellstead Plus: what it adds, each in a picture made of the onboarding's pieces, and what it costs. For someone on a plan
 * already, only Lifetime. Once it's theirs the pieces are the logo with a plus, over what they've got.
 */
export default function PlusScreen() {
  const [context] = useState(takePlusContext);
  const settings = useSettings();
  const planned = useQuery(getSchedule, [], { live: false });
  // Closed any way but its own buttons, nothing carries on.
  useEffect(() => forgetPlusCaller, []);
  const days = context.from === 'program' ? spread(context.days) : planned?.size ? [...planned.keys()].map((day) => (day + 6) % 7).sort() : spread(USUAL);
  return (
    <View style={styles.page}>
      <WhiteStatusBar />
      <Night value>{settings && planned && <Plus settings={settings} context={context} days={days} />}</Night>
    </View>
  );
}

type Props = { settings: Settings; context: PlusContext; days: readonly number[] };

function Plus({ settings, context, days }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const shop = useShop();
  const last = useQuery(getLastWorkout, [], { tables: ['workout'] });
  /** The feature it was opened from. */
  const from = context.from === 'settings' ? null : context.from;

  const [{ at, rests }, setOn] = useState<{ at: 'plus' | 'yours'; rests: boolean }>(() => ({
    at: shop.status?.plus?.product === LIFETIME ? 'yours' : 'plus',
    rests: true,
  }));
  const [shown, setShown] = useState<Shown>({ feature: from ?? plusFeatures[0].kind, acts: still });
  const [busy, setBusy] = useState<Why | null>(null);
  const [comparing, setComparing] = useState(false);

  // ---- What's drawn
  const text = Math.min(TEXT_SCALE, fontScale);
  const page = useMemo(() => pageOf(width, height, insets, text), [width, height, insets, text]);
  const single = shop.plans.length === 1;
  const [facts] = useState(() => ({ ...newFacts(settings, 0, true), days }));
  const spotAt = (place: typeof at) => spotOf(place, page, { insets, bar: 0, weighed: false, single });
  const showAt = (place: typeof at, of: Shown) => showOf(place, { ...facts, ...of }, spotAt(place), { paint: paints(settings.accent), pages: look });
  const [first] = useState(() => ({ show: showAt(at, shown), turned: turnedOf(facts) }));
  const [hardest] = useState(() => [showAt('plus', shown), showAt('yours', shown)] as const);
  /** Whether there's anything to draw the pieces on, null till it's known; and the first picture's there. */
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const [begun, setBegun] = useState(false);
  const run = useRun(first, NO_NUMBER, width, ({ what }) => {
    if (what === 'shown') setBegun(true);
    if (what === 'settled') setOn((is) => ({ ...is, rests: true }));
  });
  // Laid out anew, everything's there at once.
  const lay = useEffectEvent(() => run.answer(showAt(at, shown), 0));
  useEffect(() => {
    lay();
  }, [page, single]);

  const show = useReel({
    here: at === 'plus',
    on: at === 'plus' && begun && busy === null && !comparing,
    round: from === null,
    ...shown,
    onShow: (next, takes) => {
      setShown(next);
      run.answer(showAt('plus', next), takes);
    },
  });

  // ---- What's done
  const getPlus = async (why: Why) => {
    setBusy(why);
    const got = await (why === 'buys' ? shop.buy() : shop.restore());
    setBusy(null);
    if (!got) return;
    setOn({ at: 'yours', rests: false });
    run.go(showAt('yours', shown), turnedOf(facts));
  };

  // A plan that still renews beside Lifetime, where it can be cancelled here. The store never does it itself.
  const { renewing } = shop.status ?? {};
  const cancels = renewing?.store === storeName ? renewing.product : null;
  const carries = from && carryOn[from];
  const cancel = async (product: string) => {
    await manageSubscriptions(product).catch(() => {});
    await recheckPlus();
  };
  const says =
    at === 'plus'
      ? shop.says
      : cancels
        ? { title: `Cancel ${planTitle(cancels)}`, other: carries ?? 'Done' }
        : carries
          ? { title: carries, other: 'Done' }
          : { title: 'Done' };
  const main = () => {
    if (at === 'plus') return shop.products === null ? shop.retry() : void getPlus('buys');
    if (cancels) return void cancel(cancels);
    closePlus(carries !== null);
  };

  /** Opens one of the five in this one's place, or goes back to the one they came from and on with that. */
  const opens = (kind: AiKind) => {
    if (kind === from) return () => closePlus(true);
    if (kind === 'workout') return last ? () => router.replace({ pathname: '/workout-review', params: { id: last.id } }) : undefined;
    return () => router.replace(`/${kind}`);
  };

  const spot = spotAt(at);
  return (
    <>
      <PiecesView
        key={`${width} ${height}`}
        width={width}
        height={height}
        hardest={hardest}
        run={run.run}
        drawing={run.drawing}
        onReady={(is) => {
          setDrawn(is);
          if (!is) setBegun(true);
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.cover, covers(begun ? 0 : 1), { transitionProperty: 'opacity', transitionDuration: 400 }]}
      />
      {drawn === false && at === 'yours' && (
        <View style={[styles.mark, { left: spot.x + (yours.logo.x - yours.logo.wide / 2) * spot.k, top: spot.y - 0.3 * yours.logo.wide * spot.k }]}>
          <BrandMark size={yours.logo.wide * spot.k} color="#FFFFFF" />
        </View>
      )}
      {(at === 'plus' || !rests) && (
        <Leaf step="plus" here={at === 'plus'} words={run.words}>
          <PressScale
            accessibilityLabel="Close"
            disabled={busy !== null}
            scale={0.9}
            hitSlop={4}
            onPress={() => closePlus(false)}
            style={[styles.close, { top: page.back, left: page.side - 14, opacity: busy ? 0.4 : 1 }]}>
            <Icon ios="xmark" android="close" size={20} weight="semibold" color="#FFFFFF" />
          </PressScale>
          <Ask page={page}>Wellstead Plus</Ask>
          <Offer
            page={page}
            spot={spotAt('plus')}
            drawn={begun && drawn !== false}
            feature={shown.feature}
            acts={shown.acts}
            days={days}
            onFeature={show}
            shop={shop}
            busy={busy !== null}
            restores={busy === 'finds'}
            onRestore={() => getPlus('finds')}
            onCompare={() => setComparing(true)}
          />
        </Leaf>
      )}
      {at === 'yours' && shop.status && (
        <Leaf step="yours" here words={run.words}>
          <Yours page={page} status={shop.status} products={shop.products} opens={opens} />
        </Leaf>
      )}
      <Foot
        page={page}
        says={says}
        busy={busy === 'buys' ? 'main' : busy === 'finds' ? 'other' : null}
        onPress={main}
        onOther={() => closePlus(cancels !== null && carries !== null)}
      />
      <Compare visible={comparing} onClose={() => setComparing(false)} />
      {shop.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  mark: { position: 'absolute' },
  close: { position: 'absolute', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
