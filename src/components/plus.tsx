import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import type { AccentId } from '@/constants/accents';
import { radius, spacing, useAccentId, useColors, useNightAccent } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import type { PlusContext } from '@/lib/plus';
import { LIFETIME, PLUS_MONTHLY, REVIEWS_MONTHLY, type AiKind, type PlusProduct } from '@/lib/plus-protocol';
import { stepsSource } from '@/lib/steps';
import { storeName, type StoreProduct } from '@/lib/store';

/**
 * The pieces of the Wellstead Plus paywall: always black, whatever the theme. What it shows of a feature is a picture
 * of it with made-up training, hidden from screen readers, which read the words beside it.
 */

export const ink = {
  white: '#FFFFFF',
  soft: 'rgba(255,255,255,0.66)',
  faint: 'rgba(255,255,255,0.44)',
};

/** The paywall's greys. */
const night = { card: '#1C1C1E', row: '#242427', text: '#A1A1A8', bar: '#8E8E95', line: 'rgba(255,255,255,0.09)' };

/** The small capitals above a title, on the accent's gradient. */
export function Eyebrow({ children }: { children: string }) {
  const c = useColors();
  return <Text style={[styles.eyebrow, { color: c.gradient.low }]}>{children.toUpperCase()}</Text>;
}

/** Plus's features, in the order Plus always lists them. */
export const plusFeatures: { kind: AiKind; name: string }[] = [
  { kind: 'program', name: 'Build My Program' },
  { kind: 'workout', name: 'AI Review' },
  { kind: 'photo', name: 'From a Photo' },
  { kind: 'review', name: 'Weekly Review' },
  { kind: 'paste', name: 'Paste a Program' },
];

/** A title whose last words take the accent. */
export function Headline({ text, accent, size }: { text: string; accent: string; size: number }) {
  const { text: bright } = useNightAccent();
  return (
    <Text
      accessibilityRole="header"
      numberOfLines={2}
      adjustsFontSizeToFit
      maxFontSizeMultiplier={1.15}
      style={[styles.headline, { fontSize: size, lineHeight: headlineLine(size), letterSpacing: -size * 0.03 }]}>
      {text} <Text style={{ color: bright }}>{accent}</Text>
    </Text>
  );
}

export const headlineLine = (size: number) => Math.round(size * 1.08);

const goalWord = { muscle: 'muscle', strength: 'strength', lean: 'fat-loss', fitness: 'fitness' } as const;

/** What the paywall says first: about what the person was about to do, or Plus as a whole. */
export function plusHeadline(context: PlusContext): { text: string; accent: string } {
  switch (context.from) {
    case 'program':
      return { text: `Your ${context.days}-day ${goalWord[context.goal]} plan, in`, accent: 'seconds.' };
    case 'review':
      return { text: 'Fix what held your week', accent: 'back.' };
    case 'paste':
      return { text: 'Your program, ready to', accent: 'train.' };
    case 'photo':
      return { text: 'From the gym’s board to', accent: 'your phone.' };
    case 'workout':
      return { text: `Every ${context.name},`, accent: 'explained.' };
    case 'settings':
      return { text: 'Your programming,', accent: 'handled.' };
  }
}

const planWords: Record<PlusProduct, { title: string; per: string }> = {
  'dailygoals.plus.lifetime': { title: 'Lifetime', per: 'once' },
  'dailygoals.plus.yearly': { title: 'Yearly', per: 'a year' },
  'dailygoals.plus.monthly': { title: 'Monthly', per: 'a month' },
};

export const planTitle = (product: PlusProduct) => planWords[product].title;

/** What buying a plan means, in a line. */
export const planTerms = (product: PlusProduct, price: string) =>
  product === LIFETIME ? 'One payment. Never renews.' : `Renews at ${price} ${planWords[product].per}. Cancel anytime.`;

export type StoreProducts = Partial<Record<PlusProduct, StoreProduct>>;

/** Each plan in a row of its own, priced as the person's store prices it. */
export function PlanPicker({
  plans,
  products,
  chosen,
  onChoose,
  rowHeight,
  disabled,
}: {
  plans: PlusProduct[];
  products: StoreProducts | null;
  chosen: PlusProduct;
  onChoose: (product: PlusProduct) => void;
  rowHeight: number;
  disabled?: boolean;
}) {
  const yearly = products?.['dailygoals.plus.yearly'];
  const monthly = products?.['dailygoals.plus.monthly'];
  const saving = yearly && monthly ? Math.floor((1 - yearly.price / (monthly.price * 12)) * 100) : 0;
  return (
    <View accessibilityRole="radiogroup" style={styles.plans}>
      {plans.map((plan) => (
        <Plan
          key={plan}
          {...planWords[plan]}
          badge={plan === 'dailygoals.plus.yearly' && saving >= 5 ? `Save ${saving}%` : undefined}
          price={products?.[plan]?.displayPrice}
          chosen={chosen === plan}
          onPress={() => onChoose(plan)}
          height={rowHeight}
          disabled={disabled}
        />
      ))}
    </View>
  );
}

function Plan({
  title,
  per,
  badge,
  price,
  chosen,
  onPress,
  height,
  disabled,
}: {
  title: string;
  per: string;
  badge?: string;
  price?: string;
  chosen: boolean;
  onPress: () => void;
  height: number;
  disabled?: boolean;
}) {
  const accent = useNightAccent();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      accessibilityLabel={[title, price && `${price} ${per}`, badge].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.plan,
        { minHeight: height, opacity: pressed ? 0.8 : 1 },
        chosen ? { borderColor: accent.bright, backgroundColor: accent.tint } : styles.planOther,
      ]}>
      <View style={[styles.radio, chosen ? { backgroundColor: accent.bright } : styles.radioOff]}>
        {chosen && <Icon ios="checkmark" android="check" size={12} weight="heavy" color="#000000" />}
      </View>
      {/* The price goes under the name when a large text size or a long price leaves no room beside it. */}
      <View style={styles.planWords}>
        <View style={styles.planName}>
          <Text style={styles.planTitle}>{title}</Text>
          {badge && (
            <View style={[styles.badge, { backgroundColor: accent.tint }]}>
              <Text style={[styles.badgeText, { color: accent.text }]} numberOfLines={1}>
                {badge}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.planCost}>
          {price ? (
            <Text style={styles.planPrice} numberOfLines={1}>
              {price}
            </Text>
          ) : (
            <View style={styles.bone} />
          )}
          <Text style={styles.planPer} numberOfLines={1}>
            {per}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** The white pill that buys, with the price it takes. */
export function BuyButton({
  title,
  price,
  busy,
  disabled = busy,
  onPress,
}: {
  title: string;
  price?: string;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={price ? `${title}, ${price}` : title}
      accessibilityState={{ busy, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.buy, { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      {busy ? (
        <ActivityIndicator color="#000000" />
      ) : (
        <Text style={styles.buyText} numberOfLines={1} adjustsFontSizeToFit>
          {title}
          {price && <Text style={styles.buyPrice}> · {price}</Text>}
        </Text>
      )}
    </Pressable>
  );
}

/** Five lifts side by side in one picture, their muscles lit in each accent. */
const liftPictures: Record<AccentId, number> = {
  burgundy: require('../../assets/plus/lifts-burgundy.webp'),
  ember: require('../../assets/plus/lifts-ember.webp'),
  amber: require('../../assets/plus/lifts-amber.webp'),
  forest: require('../../assets/plus/lifts-forest.webp'),
  teal: require('../../assets/plus/lifts-teal.webp'),
  ocean: require('../../assets/plus/lifts-ocean.webp'),
  indigo: require('../../assets/plus/lifts-indigo.webp'),
  plum: require('../../assets/plus/lifts-plum.webp'),
};
const lifts = ['Bench Press', 'Bent-Over Row', 'Overhead Press', 'Pull Up', 'Squat'] as const;
const PICTURE = 60;

function Lift({ name, raw, first, children }: { name: (typeof lifts)[number]; raw?: string; first?: boolean; children: ReactNode }) {
  const accent = useNightAccent();
  const picture = liftPictures[useAccentId()];
  return (
    <View style={[styles.lift, !first && styles.rule]}>
      <View
        style={[
          styles.liftPicture,
          { experimental_backgroundImage: `radial-gradient(circle at 50% 100%, ${accent.tint}, rgba(255,255,255,0.04) 80%)` },
        ]}>
        <Image source={picture} style={[styles.liftStrip, { left: -PICTURE * lifts.indexOf(name) }]} contentFit="fill" />
      </View>
      <View style={styles.liftText}>
        {raw && <Text style={styles.raw}>{raw}</Text>}
        <Text style={styles.liftName}>{name}</Text>
      </View>
      {children}
    </View>
  );
}

const muscles = [
  { name: 'Chest', sets: 12 },
  { name: 'Back', sets: 13 },
  { name: 'Shoulders', sets: 11 },
  { name: 'Quads', sets: 6, short: true },
];

/** One feature: what it does, then what it makes. */
function Section({ title, line, children }: { title: string; line: string; children: ReactNode }) {
  return (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.line}>{line}</Text>
      <View style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </View>
  );
}

/** Each feature but the one the paywall opened for, what stays free, and the questions people ask. */
export function PlusStory({ skip }: { skip?: AiKind }) {
  const accent = useNightAccent();
  return (
    <View style={styles.story}>
      {skip !== 'program' && (
        <Section title="Build My Program" line="Answer four questions. Train tomorrow.">
          <Lift name="Bench Press" first>
            <Text style={styles.sets}>4 × 5</Text>
          </Lift>
          <Lift name="Bent-Over Row">
            <Text style={styles.sets}>4 × 6</Text>
          </Lift>
          <Lift name="Overhead Press">
            <Text style={styles.sets}>3 × 8</Text>
          </Lift>
          <Lift name="Pull Up">
            <Text style={styles.sets}>3 × 8</Text>
          </Lift>
        </Section>
      )}
      {skip !== 'workout' && (
        <Section title="AI Review" line="How it went, and what to do next time.">
          <Text style={styles.brief}>
            <Text style={styles.white}>Bench went up to 80 kg</Text> and{' '}
            <Text style={styles.white}>all four sets held.</Text> Next time,{' '}
            <Text style={{ color: accent.text }}>rest two minutes</Text> on Incline.
          </Text>
        </Section>
      )}
      {skip !== 'photo' && (
        <Section title="From a Photo" line="Point at the gym’s board. Start the workout.">
          <Lift name="Bench Press" raw="1. Bench 5x5" first>
            <Text style={styles.sets}>5 × 5</Text>
          </Lift>
          <Lift name="Bent-Over Row" raw="2. BB Row 4x8">
            <Text style={styles.sets}>4 × 8</Text>
          </Lift>
          <Lift name="Overhead Press" raw="3. OHP 3x8">
            <Text style={styles.sets}>3 × 8</Text>
          </Lift>
        </Section>
      )}
      {skip !== 'review' && (
        <Section title="Weekly Review" line="Up to three changes a week. You apply the ones you want.">
          <View style={styles.bars}>
            {muscles.map(({ name, sets, short }) => (
              <View key={name} style={styles.barRow}>
                <Text style={[styles.barName, short && styles.white]} maxFontSizeMultiplier={1.15}>{name}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${(sets / 16) * 100}%`, backgroundColor: short ? accent.bright : night.bar },
                    ]}
                  />
                </View>
                <Text style={[styles.barSets, short && styles.white]} maxFontSizeMultiplier={1.15}>{sets}</Text>
              </View>
            ))}
          </View>
          <Lift name="Squat">
            <View style={[styles.badge, { backgroundColor: accent.tint }]}>
              <Text style={[styles.change, { color: accent.text }]}>+2 sets</Text>
            </View>
          </Lift>
        </Section>
      )}
      {skip !== 'paste' && (
        <Section title="Paste a Program" line="From a coach, a book or a forum. Every set kept.">
          <Lift name="Bench Press" raw="A1. BB bench 4x8-10" first>
            <Text style={styles.sets}>4 × 8–10</Text>
          </Lift>
          <Lift name="Bent-Over Row" raw="A2. BOR 4x10">
            <Text style={styles.sets}>4 × 10</Text>
          </Lift>
          <Lift name="Overhead Press" raw="B. OHP 12/10/8">
            <Text style={styles.sets}>12, 10, 8</Text>
          </Lift>
        </Section>
      )}
      <FreeTable />
      <Questions />
    </View>
  );
}

const freeRows: { name: string; free: 'yes' | 'try' | 'no'; plus?: string }[] = [
  { name: 'Logging and templates', free: 'yes' },
  { name: `Sync and ${stepsSource}`, free: 'yes' },
  { name: 'Next weight and Up Next', free: 'yes' },
  { name: 'Build My Program', free: 'try' },
  { name: 'AI Review', free: 'try' },
  { name: 'From a Photo', free: 'try' },
  { name: 'Weekly Review fixes', free: 'try' },
  { name: 'Paste a Program', free: 'try' },
  { name: 'AI Reviews a month', free: 'no', plus: String(REVIEWS_MONTHLY) },
  { name: 'Everything else a month', free: 'no', plus: String(PLUS_MONTHLY) },
];

/** What's free and what Plus adds, side by side. */
function FreeTable() {
  const accent = useNightAccent();
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.title, styles.titleAlone]}>
        Everything free stays free.
      </Text>
      <View style={[styles.card, styles.table]}>
        <View style={styles.tableHead} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[styles.tableHeadText, styles.cell]} maxFontSizeMultiplier={1.15}>Free</Text>
          <Text style={[styles.tableHeadText, styles.cell, styles.white]} maxFontSizeMultiplier={1.15}>Plus</Text>
        </View>
        {freeRows.map((row) => (
          <View
            key={row.name}
            style={[styles.tableRow, styles.rule]}
            accessible
            accessibilityLabel={`${row.name}: free, ${row.free === 'yes' ? 'yes' : row.free === 'try' ? 'one try' : 'no'}; Plus, ${row.plus ?? 'yes'}`}>
            <Text style={styles.tableName}>{row.name}</Text>
            <View style={styles.cell}>
              {row.free === 'yes' ? (
                <Icon ios="checkmark" android="check" size={14} weight="semibold" color={night.text} />
              ) : (
                <Text style={styles.tableTry} maxFontSizeMultiplier={1.15}>{row.free === 'try' ? '1 try' : '—'}</Text>
              )}
            </View>
            <View style={styles.cell}>
              {row.plus ? (
                <Text style={styles.tablePlus}>{row.plus}</Text>
              ) : (
                <Icon ios="checkmark" android="check" size={14} weight="bold" color={accent.text} />
              )}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const questions = [
  {
    q: 'Is there a limit?',
    a: `${REVIEWS_MONTHLY} AI Reviews a month, and ${PLUS_MONTHLY} programs, photos or weekly reviews, on every plan, Lifetime too.`,
  },
  {
    q: 'Can I cancel anytime?',
    a: `Yes, in ${storeName === 'google' ? 'Google Play' : 'your Apple Account'}. Plus runs to the end of what you paid for. Lifetime has nothing to cancel.`,
  },
  { q: 'What happens to my programs if I stop?', a: 'They stay. Everything Plus made is yours, as ordinary templates.' },
  {
    q: 'What does the AI see?',
    a: 'Only your training: goal, exercises, sets and dates, and any text or photo you give it. Heart rate only if you turn it on. Never your name or email.',
  },
];

function Questions() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.title, styles.titleAlone]}>
        Questions
      </Text>
      <View style={[styles.card, styles.questions]}>
        {questions.map(({ q, a }, i) => (
          <View key={q} style={i > 0 && styles.rule}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open === q }}
              onPress={() => setOpen(open === q ? null : q)}
              style={({ pressed }) => [styles.question, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={styles.questionText}>{q}</Text>
              <View style={open === q && styles.turned}>
                <Icon ios="chevron.down" android="keyboard_arrow_down" size={14} weight="semibold" color={night.text} />
              </View>
            </Pressable>
            {open === q && (
              <Animated.Text entering={fadeIn(200)} style={styles.answer}>
                {a}
              </Animated.Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontSize: 13, fontWeight: '700', letterSpacing: 1.4 },
  white: { color: ink.white },
  brief: { color: ink.faint, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, padding: 18 },
  headline: { color: ink.white, fontWeight: '700' },
  plans: { gap: 8, paddingHorizontal: spacing.md },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 2,
  },
  planOther: { borderColor: 'transparent', backgroundColor: 'rgba(36,36,39,0.92)' },
  radio: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  radioOff: { borderWidth: 2, borderColor: '#5A5A60' },
  planWords: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 10 },
  planName: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  planCost: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  planTitle: { color: ink.white, fontSize: 17, fontWeight: '600' },
  badge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, borderCurve: 'continuous' },
  badgeText: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  planPrice: { color: ink.white, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  planPer: { minWidth: 56, color: night.text, fontSize: 15 },
  bone: { width: 64, height: 16, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.14)' },
  buy: { minHeight: 56, borderRadius: radius.pill, backgroundColor: ink.white, alignItems: 'center', justifyContent: 'center' },
  buyText: { color: '#000000', fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  buyPrice: { color: '#5C5C62', fontWeight: '400' },
  story: { gap: 56, paddingTop: 96, paddingHorizontal: spacing.md },
  title: {
    color: ink.white,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
    paddingHorizontal: spacing.sm,
  },
  titleAlone: { marginBottom: 14 },
  line: { color: night.text, fontSize: 17, lineHeight: 23, paddingHorizontal: spacing.sm, marginTop: 4, marginBottom: spacing.md },
  card: { borderRadius: 22, borderCurve: 'continuous', backgroundColor: night.card, paddingVertical: 4, overflow: 'hidden' },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: night.line },
  lift: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingLeft: 10, paddingRight: spacing.md },
  liftPicture: {
    width: PICTURE,
    height: PICTURE,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: night.row,
  },
  liftStrip: { position: 'absolute', top: 0, width: PICTURE * lifts.length, height: PICTURE },
  liftText: { flex: 1 },
  liftName: { color: ink.white, fontSize: 17, lineHeight: 22, fontWeight: '600' },
  raw: { color: night.text, fontSize: 13, lineHeight: 18, fontFamily: process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace' },
  sets: { color: night.text, fontSize: 17, fontVariant: ['tabular-nums'] },
  change: { fontSize: 15, fontWeight: '600' },
  bars: { paddingHorizontal: spacing.md, paddingTop: 10, paddingBottom: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 },
  barName: { width: 88, color: night.text, fontSize: 17 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.10)' },
  barFill: { height: 8, borderRadius: 4 },
  barSets: { width: 24, textAlign: 'right', color: night.text, fontSize: 17, fontVariant: ['tabular-nums'] },
  table: { paddingVertical: 0, paddingLeft: spacing.md, paddingRight: spacing.sm },
  tableHead: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', height: 40 },
  tableHeadText: { color: night.text, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  tableName: { flex: 1, color: ink.white, fontSize: 17 },
  tableTry: { color: night.text, fontSize: 15 },
  tablePlus: { color: ink.white, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  cell: { width: 52, alignItems: 'center' },
  questions: { paddingVertical: 0, paddingHorizontal: spacing.md },
  question: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8 },
  questionText: { flex: 1, color: ink.white, fontSize: 17 },
  turned: { transform: [{ rotate: '180deg' }] },
  answer: { color: night.text, fontSize: 15, lineHeight: 21, paddingBottom: spacing.md },
});
