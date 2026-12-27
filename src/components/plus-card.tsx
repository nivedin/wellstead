import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { FormGroup } from '@/components/form';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { Eyebrow, ink, planTitle, plusFeatures } from '@/components/plus';
import { spacing, useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import { openPlus, recheckPlus, usePlus } from '@/lib/plus';
import { LIFETIME, PLUS_MONTHLY, REVIEWS_MONTHLY, type PlusStatus } from '@/lib/plus-protocol';
import { canBuy, manageSubscriptions, storeName, storeProducts } from '@/lib/store';

/** From this many left in a month, the card counts them; above it, it doesn't. */
const FEW = 5;

/** When the month's requests come back: the 1st, UTC. */
const resetDay = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const endDay = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Settings' Wellstead Plus, signed in: what it gives, what's left this month once few are, and the way to manage it on
 * every phone the account has it on; or, where Plus is sold, what it adds and which free tries are left.
 */
export function PlusCard() {
  const status = usePlus();
  if (!status || (!status.plus && !canBuy)) return null;
  return (
    <Animated.View entering={fadeIn(200)} style={styles.block}>
      {status.plus ? <Member status={status} /> : <Invite status={status} />}
    </Animated.View>
  );
}

function Member({ status }: { status: PlusStatus }) {
  const plus = status.plus!;
  const plan = planTitle(plus.product);
  const forLife = plus.product === LIFETIME;
  const lifetimePrice = useLifetimePrice(!forLife);
  // The subscription there is to manage here: the plan itself, or one that still renews beside Lifetime.
  const managed = forLife ? status.renewing : plus;
  // Counted apart, so whichever is nearer its end.
  const few = [
    { left: status.reviews_left, of: REVIEWS_MONTHLY, words: status.reviews_left === 1 ? 'AI Review' : 'AI Reviews' },
    {
      left: status.left,
      of: PLUS_MONTHLY,
      words: status.left === 1 ? 'program, photo or weekly review' : 'programs, photos or weekly reviews',
    },
  ]
    .filter(({ left }) => left <= FEW)
    .sort((a, b) => a.left - b.left)[0];
  const ends = forLife
    ? status.renewing && `${planTitle(status.renewing.product)} still renews ${endDay(status.renewing.until)}`
    : `${plus.renews ? 'Renews' : 'Ends'} ${endDay(plus.until)}`;
  const said = ends ? ` ${ends}.` : '';
  return (
    <>
      <View
        style={styles.card}
        accessible
        accessibilityLabel={
          few
            ? `Wellstead Plus, ${plan}. ${few.left} ${few.words} left this month. More on ${resetDay(status.resets_at)}.${said}`
            : `Wellstead Plus, ${plan}. Your programming, handled.${said}`
        }>
        <GrainyGradient deep />
        <View style={styles.inside}>
          <View style={styles.head}>
            <Eyebrow>{`Wellstead Plus · ${plan}`}</Eyebrow>
          </View>
          {few ? (
            <>
              <View style={styles.count}>
                <Text style={styles.left}>{few.left}</Text>
                <Text style={styles.countWords}>{few.words} left this month</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${(few.left / few.of) * 100}%` }]} />
              </View>
              <View style={styles.foot}>
                <Text style={styles.footText}>More on {resetDay(status.resets_at)}</Text>
                {ends && <Text style={styles.footText}>{ends}</Text>}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.invite}>Your programming, handled.</Text>
              <View style={styles.tries}>
                {plusFeatures.map(({ kind, name }) => (
                  <View key={kind} style={styles.try}>
                    <Icon ios="checkmark" android="check" size={11} weight="bold" color={ink.white} />
                    <Text style={styles.tryName}>{name}</Text>
                  </View>
                ))}
              </View>
              {ends && <Text style={styles.footText}>{ends}</Text>}
            </>
          )}
        </View>
      </View>
      {(lifetimePrice || (canBuy && managed?.store === storeName)) && (
        <FormGroup>
          {lifetimePrice && (
            <LinkRow label="Get Lifetime" value={lifetimePrice} onPress={() => openPlus({ from: 'settings' })} />
          )}
          {canBuy && managed?.store === storeName && (
            <LinkRow
              label="Manage Subscription"
              separator={lifetimePrice !== null}
              onPress={async () => {
                await manageSubscriptions(managed.product).catch(() => {});
                await recheckPlus();
              }}
            />
          )}
        </FormGroup>
      )}
    </>
  );
}

function LinkRow({ label, value, separator, onPress }: { label: string; value?: string; separator?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {({ pressed }) => (
        <View
          style={[
            styles.row,
            separator && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
            { opacity: pressed ? 0.6 : 1 },
          ]}>
          <Text style={[styles.rowLabel, { color: c.accent }]}>{label}</Text>
          {value && <Text style={[styles.rowValue, { color: c.textSecondary }]}>{value}</Text>}
          <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={c.textSecondary} />
        </View>
      )}
    </Pressable>
  );
}

/** Lifetime's price where this phone's store sells it; null until it says so, or while not `wanted`. */
function useLifetimePrice(wanted: boolean): string | null {
  const [price, setPrice] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    storeProducts([LIFETIME])
      .then(([lifetime]) => !gone && setPrice(lifetime?.displayPrice ?? null))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [wanted]);
  return wanted ? price : null;
}

function Invite({ status }: { status: PlusStatus }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Wellstead Plus. Your programming, handled."
      onPress={() => openPlus({ from: 'settings' })}>
      {({ pressed }) => (
        <View style={[styles.card, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          <GrainyGradient deep />
          <View style={styles.inside}>
            <View style={styles.head}>
              <Eyebrow>Wellstead Plus</Eyebrow>
              <View style={styles.more}>
                <Icon ios="chevron.right" android="chevron_right" size={13} weight="bold" color={ink.white} />
              </View>
            </View>
            <Text style={styles.invite}>Your programming, handled.</Text>
            <View style={styles.tries}>
              {plusFeatures.map(({ kind, name }) => {
                const free = status.free[kind];
                return (
                  <View key={kind} style={[styles.try, !free && styles.tryUsed]}>
                    {!free && <Icon ios="checkmark" android="check" size={11} weight="bold" color={ink.faint} />}
                    <Text style={[styles.tryName, !free && styles.tryNameUsed]}>{name}</Text>
                    {free && <Text style={styles.tryFree}>1 free</Text>}
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  card: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', minHeight: 150 },
  inside: { padding: 18, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 },
  countWords: { flex: 1, color: ink.soft, fontSize: 15 },
  left: { color: ink.white, fontSize: 44, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: ink.white },
  foot: { flexDirection: 'row', justifyContent: 'space-between' },
  footText: { color: ink.soft, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  rowLabel: { flex: 1, fontSize: 17 },
  rowValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  more: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  invite: { color: ink.white, fontSize: 26, lineHeight: 30, fontWeight: '700', letterSpacing: -0.6, marginBottom: 6 },
  tries: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  try: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  tryUsed: { backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.12)' },
  tryName: { color: ink.white, fontSize: 13, fontWeight: '600' },
  tryNameUsed: { color: ink.faint, fontWeight: '500' },
  tryFree: { color: ink.soft, fontSize: 11, fontWeight: '600' },
});
