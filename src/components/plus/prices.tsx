import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import type { PlusProduct } from '@/lib/plus-protocol';
import { planWords } from '@/lib/plus-words';
import type { StoreProduct } from '@/lib/store';

export type StoreProducts = Partial<Record<PlusProduct, StoreProduct>>;

/** Between two, how round they are, and how long the ring takes from one to the other. */
const GAP = 8;
const ROUND = 22;
const SLIDES = { ms: 320, by: cubicBezier(0.3, 0, 0.1, 1) };
/** The plan's name and its price, what's beside each, and about how wide they are for each point of their size. */
const TITLE = { size: 15, beside: 50, ems: 3.85 };
const PRICE = { size: 20, beside: 24, ems: { digit: 0.64, mark: 0.3 } };
const emsOf = (price: string) => [...price].reduce((ems, letter) => ems + (/[\s.,'’]/.test(letter) ? PRICE.ems.mark : PRICE.ems.digit), 0);

type Props = {
  plans: readonly PlusProduct[];
  /** What the store asks for them, once it has said. */
  products: StoreProducts | null | undefined;
  picked: PlusProduct;
  /** How wide all of them are, how tall, and how far their words follow the phone's text size. */
  width: number;
  height: number;
  text: number;
  disabled: boolean;
  onPick: (plan: PlusProduct) => void;
};

/** The plans, each a button with its price as the store writes it. The one that's picked has a check, and the ring goes to it. */
export function Prices({ plans, products, picked, width, height, text, disabled, onPick }: Props) {
  const still = useReducedMotion();
  const wide = (width - GAP * (plans.length - 1)) / plans.length;
  // All as large as the longest can be.
  const longest = Math.max(0, ...plans.map((plan) => emsOf(products?.[plan]?.displayPrice ?? '')));
  const sizes = {
    title: Math.min(TITLE.size * text, (wide - TITLE.beside) / TITLE.ems),
    price: Math.min(PRICE.size * text, longest ? (wide - PRICE.beside) / longest : Infinity),
  };
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Plans" style={[styles.plans, { height }]}>
      {plans.map((plan) => (
        <Price
          key={plan}
          plan={plan}
          price={products?.[plan]?.displayPrice}
          picked={plan === picked}
          text={text}
          sizes={sizes}
          disabled={disabled}
          onPress={() => {
            if (plan !== picked) Haptics.selectionAsync();
            onPick(plan);
          }}
        />
      ))}
      <Animated.View
        style={[
          styles.ring,
          { width: wide, height, transform: [{ translateX: plans.indexOf(picked) * (wide + GAP) }] },
          { transitionProperty: 'transform', transitionDuration: still ? 0 : SLIDES.ms, transitionTimingFunction: SLIDES.by },
        ]}
      />
    </View>
  );
}

type PriceProps = {
  plan: PlusProduct;
  price?: string;
  picked: boolean;
  text: number;
  sizes: { title: number; price: number };
  disabled: boolean;
  onPress: () => void;
};

function Price({ plan, price, picked, text, sizes, disabled, onPress }: PriceProps) {
  const paper = usePaper();
  const { title, per } = planWords[plan];
  const pressed = useSharedValue(0);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  const ink = { color: picked ? paper.ink : 'rgba(255, 255, 255, 0.79)' };
  const fits = { numberOfLines: 1, adjustsFontSizeToFit: true, allowFontScaling: false } as const;
  return (
    <PressScale
      accessibilityRole="radio"
      accessibilityState={{ checked: picked, disabled }}
      accessibilityLabel={price ? `${title}, ${price} ${per}` : title}
      disabled={disabled}
      scale={0.96}
      pressed={pressed}
      onPress={onPress}
      style={styles.plan}>
      <Animated.View
        style={[
          styles.face,
          { backgroundColor: picked ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.09)', transitionProperty: 'backgroundColor', transitionDuration: 250 },
        ]}
      />
      <Animated.View style={[styles.face, { backgroundColor: 'rgba(255, 255, 255, 0.07)' }, lit]} />
      <Text {...fits} minimumFontScale={0.7} style={[styles.title, ink, { fontSize: sizes.title, lineHeight: 21 * text }]}>
        {title}
      </Text>
      {price ? (
        <Text {...fits} minimumFontScale={0.5} style={[styles.price, ink, { fontSize: sizes.price, lineHeight: 27 * text }]}>
          {price}
        </Text>
      ) : (
        <View style={[styles.asked, { height: 27 * text }]}>
          <View style={styles.bone} />
        </View>
      )}
      <View style={styles.radio}>
        <View style={styles.open} />
        <Animated.View
          style={[styles.checked, { opacity: picked ? 1 : 0, transform: [{ scale: picked ? 1 : 0.7 }], transitionProperty: ['opacity', 'transform'], transitionDuration: 200 }]}>
          <Icon ios="checkmark" android="check" size={11} weight="heavy" color="#000000" />
        </Animated.View>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  plans: { flexDirection: 'row', gap: GAP },
  plan: { flex: 1, justifyContent: 'center', paddingLeft: 14, paddingRight: 10 },
  face: { ...StyleSheet.absoluteFill, borderRadius: ROUND, borderCurve: 'continuous' },
  // Beside the check.
  title: { fontWeight: '600', letterSpacing: -0.15, marginRight: 22 },
  price: { fontWeight: '700', letterSpacing: -0.44, fontVariant: ['tabular-nums'] },
  asked: { justifyContent: 'center' },
  bone: { width: 52, height: 13, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.14)' },
  radio: { position: 'absolute', right: 11, top: 13, width: 20, height: 20 },
  open: { ...StyleSheet.absoluteFill, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.44)' },
  checked: { ...StyleSheet.absoluteFill, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: ROUND,
    borderCurve: 'continuous',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    pointerEvents: 'none',
  },
});
