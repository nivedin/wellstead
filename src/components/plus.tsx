import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';
import type { PlusContext } from '@/lib/plus';
import { PLUS_MONTHLY, type AiKind, type PlusProduct } from '@/lib/plus-protocol';
import { stepsSource } from '@/lib/steps';
import { storeName, type StoreProduct } from '@/lib/store';

/**
 * The pieces of the Wellstead Plus paywall: always dark, on the accent's near-black, whatever the theme. What it shows
 * of a feature is a picture of it with made-up training, hidden from screen readers, which read the words beside it.
 */

export const ink = {
  white: '#FFFFFF',
  soft: 'rgba(255,255,255,0.66)',
  faint: 'rgba(255,255,255,0.44)',
  glass: 'rgba(255,255,255,0.06)',
  edge: 'rgba(255,255,255,0.12)',
  bone: 'rgba(255,255,255,0.14)',
};

const icons = {
  build: { ios: 'calendar', android: 'calendar_month' },
  review: { ios: 'chart.bar.fill', android: 'bar_chart' },
  paste: { ios: 'doc.text.fill', android: 'description' },
  check: { ios: 'checkmark', android: 'check' },
  choose: { ios: 'checkmark.circle', android: 'check_circle' },
  match: { ios: 'magnifyingglass', android: 'search' },
  list: { ios: 'list.bullet', android: 'format_list_bulleted' },
} satisfies Record<string, IconName>;

/** A picture, not words: screen readers pass over it. */
function Picture({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {children}
    </View>
  );
}

/** The small capitals above a title. */
export function Eyebrow({ children }: { children: string }) {
  const c = useColors();
  return <Text style={[styles.eyebrow, { color: c.gradient.low }]}>{children.toUpperCase()}</Text>;
}

/** A title whose last words take the accent. */
export function Headline({
  text,
  accent,
  size = 34,
  center = false,
}: {
  text: string;
  accent: string;
  size?: number;
  center?: boolean;
}) {
  const c = useColors();
  return (
    <Text
      accessibilityRole="header"
      style={[
        styles.headline,
        { fontSize: size, lineHeight: Math.round(size * 1.12), letterSpacing: -size / 38 },
        center && styles.center,
      ]}>
      {text} <Text style={{ color: c.accentBright }}>{accent}</Text>
    </Text>
  );
}

function Body({ children }: { children: string }) {
  return <Text style={styles.body}>{children}</Text>;
}

/** The accent's square behind a white symbol. */
function Badge({ icon, size = 32 }: { icon: IconName; size?: number }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          experimental_backgroundImage: `linear-gradient(160deg, ${c.accentBright}, ${c.accentFill})`,
        },
      ]}>
      <Icon {...icon} size={size * 0.5} weight="semibold" color={ink.white} />
    </View>
  );
}

/** What a feature does for the person, in a line and a little more. */
function Point({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  return (
    <View style={styles.point}>
      <Badge icon={icon} />
      <View style={styles.pointText}>
        <Text style={styles.pointTitle}>{title}</Text>
        <Text style={styles.pointDetail}>{detail}</Text>
      </View>
    </View>
  );
}

/** Plus's three features, a line each on what they give, in the order Plus always lists them. */
export const plusFeatures: { kind: AiKind; name: string; line: string }[] = [
  { kind: 'program', name: 'Build My Program', line: 'A new program when you want one' },
  { kind: 'review', name: 'Weekly Review', line: 'Changes for the week ahead' },
  { kind: 'paste', name: 'Paste a Program', line: 'Any program, ready to train' },
];

const featureIcons: Record<AiKind, IconName> = { program: icons.build, review: icons.review, paste: icons.paste };

/** What Plus gives, once it's bought: each feature and what it does, without a count. */
export function PlusFeatures() {
  return (
    <Glass style={styles.features}>
      {plusFeatures.map(({ kind, name, line }, i) => (
        <View key={kind}>
          {i > 0 && <View style={styles.featureRule} />}
          <View style={styles.feature} accessible accessibilityLabel={`${name}. ${line}.`}>
            <Point icon={featureIcons[kind]} title={name} detail={line} />
          </View>
        </View>
      ))}
    </Glass>
  );
}

function Bone({ width, height = 8 }: { width: `${number}%`; height?: number }) {
  return <View style={[styles.bone, { width, height }]} />;
}

function Glass({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.glass, style]}>{children}</View>;
}

function Chip({ title, dot }: { title: string; dot?: boolean }) {
  const c = useColors();
  return (
    <View style={styles.chip}>
      {dot && <View style={[styles.chipDot, { backgroundColor: c.accentBright }]} />}
      <Text style={styles.chipText}>{title}</Text>
    </View>
  );
}

const week = [
  { day: 'M', name: 'Upper' },
  { day: 'T', name: 'Lower' },
  { day: 'W' },
  { day: 'T', name: 'Upper' },
  { day: 'F', name: 'Lower' },
  { day: 'S' },
  { day: 'S' },
];

/** A week of training days, each named, as Build My Program schedules them. */
function WeekTiles() {
  const c = useColors();
  return (
    <View style={styles.tiles}>
      {week.map((tile, i) => (
        <View key={i} style={[styles.tile, tile.name ? styles.tileOn : styles.tileOff]}>
          <Text style={[styles.tileDay, { color: tile.name ? c.accentFill : ink.faint }]}>{tile.day}</Text>
          {tile.name && <Text style={[styles.tileName, { color: c.accentFill }]}>{tile.name}</Text>}
        </View>
      ))}
    </View>
  );
}

/** Sets a muscle got, against the range the goal asks for: short ones in the accent. */
function MuscleBars() {
  const c = useColors();
  const rows = [
    { name: 'Chest', sets: 12 },
    { name: 'Back', sets: 13 },
    { name: 'Shoulders', sets: 11 },
    { name: 'Hamstrings', sets: 6, short: true },
  ];
  return (
    <View style={styles.bars}>
      {rows.map((row) => (
        <View key={row.name} style={styles.barRow}>
          <Text style={[styles.barName, row.short && styles.barNameShort]}>{row.name}</Text>
          <View style={styles.barTrack}>
            {/* The goal's range, 10 to 14 of 16. */}
            <View style={styles.barRange} />
            <View
              style={[
                styles.barFill,
                { width: `${(row.sets / 16) * 100}%`, backgroundColor: row.short ? c.accentBright : ink.soft },
              ]}
            />
          </View>
          <Text style={[styles.barSets, row.short && { color: ink.white }]}>{row.sets}</Text>
        </View>
      ))}
    </View>
  );
}

/** Build My Program, Weekly Review and Paste a Program, fanned out. */
function FeatureStack() {
  const c = useColors();
  return (
    <Picture style={styles.stack}>
      <Glass style={[styles.stackCard, styles.stackLeft]}>
        <View style={styles.stackHead}>
          <Badge icon={icons.paste} size={28} />
          <View>
            <Text style={styles.stackTitle}>Paste a Program</Text>
            <Text style={styles.stackNote}>Read set by set</Text>
          </View>
        </View>
        <Text style={styles.mono}>{'A1. DB bench 4x8–10\nA2. SA row 4x10'}</Text>
      </Glass>
      <Glass style={[styles.stackCard, styles.stackRight]}>
        <View style={styles.stackHead}>
          <Badge icon={icons.review} size={28} />
          <View>
            <Text style={styles.stackTitle}>Weekly Review</Text>
            <Text style={styles.stackNote}>Fixes what’s off</Text>
          </View>
        </View>
        <MuscleBars />
      </Glass>
      <View
        style={[
          styles.stackFront,
          {
            experimental_backgroundImage: `linear-gradient(155deg, ${c.gradient.base} 10%, ${c.gradient.left} 70%, ${c.gradient.right})`,
          },
        ]}>
        <Text style={styles.frontNote}>Built · 4 days</Text>
        <Text style={styles.frontTitle}>Upper Lower</Text>
        <WeekTiles />
      </View>
    </Picture>
  );
}

/** A day of a program still being written. */
function DayCard({ title }: { title: string }) {
  const c = useColors();
  return (
    <Glass style={styles.dayCard}>
      <View style={styles.dayHead}>
        <Text style={[styles.dayTitle, { color: c.gradient.low }]} numberOfLines={1}>
          {title.toUpperCase()}
        </Text>
        <View style={[styles.dayDot, { backgroundColor: c.accentBright }]} />
      </View>
      <Bone width="70%" height={9} />
      <Bone width="88%" height={6} />
      <Bone width="52%" height={6} />
    </Glass>
  );
}

function TitleBlock({ eyebrow, text, accent, body }: { eyebrow: string; text: string; accent: string; body?: string }) {
  return (
    <View style={styles.titleBlock}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Headline text={text} accent={accent} />
      {body && <Body>{body}</Body>}
    </View>
  );
}

const goalWord = { muscle: 'muscle', strength: 'strength', lean: 'fat-loss', fitness: 'fitness' } as const;

/** The top of the paywall: what the person was about to do, or Plus as a whole. */
export function PlusHero({ context }: { context: PlusContext }) {
  switch (context.from) {
    case 'program':
      return (
        <View style={styles.hero}>
          <TitleBlock
            eyebrow="Build My Program"
            text={`Your ${context.days}-day ${goalWord[context.goal]} plan, in`}
            accent="seconds."
          />
          <Picture style={styles.heroPicture}>
            <View style={styles.chips}>
              {context.chips.map((chip) => (
                <Chip key={chip} title={chip} />
              ))}
            </View>
            <View style={styles.dayGrid}>
              {Array.from({ length: Math.min(context.days, 4) }, (_, i) => (
                <DayCard key={i} title={`Day ${i + 1}`} />
              ))}
            </View>
          </Picture>
          <View style={styles.points}>
            <Point icon={icons.build} title="Your weekly schedule" detail="So Up Next always knows what’s due" />
            <Point icon={icons.review} title="Kept right every week" detail="Weekly Review adjusts it as you train" />
          </View>
        </View>
      );
    case 'review':
      return (
        <View style={styles.hero}>
          <TitleBlock eyebrow={`Weekly Review · ${context.week}`} text="Fix what held your week" accent="back." />
          <Picture style={styles.heroPicture}>
            <View style={styles.chips}>
              {context.chips.map((chip) => (
                <Chip key={chip} title={chip} dot />
              ))}
            </View>
            <View style={styles.changes}>
              {[1, 2, 3].map((n) => (
                <Glass key={n} style={styles.change}>
                  <View style={styles.changeText}>
                    <Text style={styles.changeTitle}>CHANGE {n}</Text>
                    <Bone width={n === 2 ? '62%' : '80%'} />
                  </View>
                  <View style={styles.changeCircle} />
                </Glass>
              ))}
            </View>
          </Picture>
          <View style={styles.points}>
            <Point icon={icons.choose} title="You choose what changes" detail="Untick any you don’t want, then Apply" />
            <Point icon={icons.review} title="A fresh look every week" detail="As your training changes" />
          </View>
        </View>
      );
    case 'paste':
      return (
        <View style={styles.hero}>
          <TitleBlock eyebrow="Paste a Program" text="Your program, ready to" accent="train." />
          <Picture style={styles.heroPicture}>
            {context.lines.length > 0 && (
              <Glass style={styles.quote}>
                <Text style={styles.quoteTitle} numberOfLines={1}>
                  {context.lines[0]}
                </Text>
                {context.lines.length > 1 && (
                  <Text style={styles.mono} numberOfLines={3}>
                    {context.lines.slice(1).join('\n')}
                  </Text>
                )}
              </Glass>
            )}
            <View style={styles.dayGrid}>
              <DayCard title="Day 1" />
              <DayCard title="Day 2" />
            </View>
          </Picture>
          <View style={styles.points}>
            <Point icon={icons.match} title="Matched to your exercises" detail="DB bench, SA row, BSS: read like a lifter would" />
            <Point icon={icons.list} title="Every set, superset and note" detail="Warm-ups, drops, 12/10/8, rest and RPE" />
          </View>
        </View>
      );
    case 'settings':
      return (
        <View style={styles.hero}>
          <FeatureStack />
          <TitleBlock
            eyebrow="Wellstead Plus"
            text="Your programming,"
            accent="handled."
            body="Build a program, paste any program, and get a review every week that keeps it right."
          />
        </View>
      );
  }
}

/** One feature, told: its picture, then what it does. */
function Section({ eyebrow, title, body, children }: { eyebrow: string; title: string; body: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Picture>{children}</Picture>
      <View style={styles.sectionText}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Text>
        <Body>{body}</Body>
      </View>
    </View>
  );
}

/** Each feature but the one the paywall opened for, what stays free, and the questions people ask. */
export function PlusStory({ skip }: { skip?: AiKind }) {
  const c = useColors();
  return (
    <View style={styles.story}>
      {skip !== 'program' && (
        <Section
          eyebrow="Build My Program"
          title="Answer four questions. Train tomorrow."
          body="Your goal, days a week, equipment and experience become a template for each day, sets and reps for your level, and a weekly schedule.">
          <Glass style={styles.storyCard}>
            <View style={styles.chips}>
              {['Get Stronger', '4 days a week', 'Full gym', 'Intermediate'].map((chip) => (
                <Chip key={chip} title={chip} />
              ))}
            </View>
            <WeekTiles />
          </Glass>
        </Section>
      )}
      {skip !== 'review' && (
        <Section
          eyebrow="Weekly Review"
          title="Your plan, kept right."
          body="Every week Plus reads your sets per muscle, stalled lifts and missed days, and suggests up to three changes. You apply the ones you want.">
          <Glass style={styles.storyCard}>
            <MuscleBars />
            <View style={styles.storyChanges}>
              {['+ 2 sets Romanian Deadlift · Lower A', 'Swap Incline Bench for Dips'].map((line) => (
                <View key={line} style={styles.storyChange}>
                  <Icon {...icons.check} size={13} weight="bold" color={c.accentBright} />
                  <Text style={styles.storyChangeText}>{line}</Text>
                </View>
              ))}
            </View>
          </Glass>
        </Section>
      )}
      {skip !== 'paste' && (
        <Section
          eyebrow="Paste a Program"
          title="Any program. Every set."
          body="From a coach, a book or a forum: paste it and every exercise, set, superset and note becomes a template.">
          <View style={styles.pasteRow}>
            <View style={styles.note}>
              <Text style={styles.noteText}>{'A1. DB bench 4x8–10\nA2. SA row 4x10\nB. Incline 12/10/8\n   + drop'}</Text>
            </View>
            <Icon ios="chevron.right" android="chevron_right" size={14} weight="bold" color={ink.faint} />
            <Glass style={styles.result}>
              {[
                ['Bench Press', '4 × 8–10'],
                ['One Arm Row', '4 × 10'],
                ['Incline Press', '12, 10, 8'],
              ].map(([name, sets]) => (
                <View key={name} style={styles.resultRow}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.resultSets}>{sets}</Text>
                </View>
              ))}
              <Text style={[styles.resultNote, { color: c.gradient.low }]}>Superset A · drop set kept</Text>
            </Glass>
          </View>
        </Section>
      )}
      <FreeTable />
      <Questions />
    </View>
  );
}

const freeRows: { name: string; free: 'yes' | 'try' | 'no'; plus: string | null }[] = [
  { name: 'Logging and templates', free: 'yes', plus: null },
  { name: `Sync and ${stepsSource}`, free: 'yes', plus: null },
  { name: 'Next weight and Up Next', free: 'yes', plus: null },
  { name: 'Build My Program', free: 'try', plus: null },
  { name: 'Weekly Review fixes', free: 'try', plus: null },
  { name: 'Paste a Program', free: 'try', plus: null },
  { name: 'Programs or reviews', free: 'no', plus: `${PLUS_MONTHLY} a month` },
];

/** What's free and what Plus adds, side by side. */
function FreeTable() {
  const c = useColors();
  return (
    <View style={styles.tableBlock}>
      <Text accessibilityRole="header" style={styles.blockTitle}>
        Everything free stays free.
      </Text>
      <View style={styles.table}>
        <View
          style={[
            styles.plusColumn,
            { experimental_backgroundImage: `linear-gradient(180deg, ${c.accentFill}, ${c.gradient.base})` },
          ]}
        />
        <View style={styles.tableRow}>
          <Text style={styles.tableName} />
          <Text style={[styles.tableHead, styles.freeCell]}>Free</Text>
          <Text style={[styles.tableHead, styles.plusCell, { color: ink.white }]}>Plus</Text>
        </View>
        {freeRows.map((row, i) => (
          <View
            key={row.name}
            style={[styles.tableRow, i > 0 && styles.tableRule]}
            accessible
            accessibilityLabel={`${row.name}: free, ${row.free === 'yes' ? 'yes' : row.free === 'try' ? 'one try' : 'no'}; Plus, ${row.plus ?? 'yes'}`}>
            <Text style={styles.tableName}>{row.name}</Text>
            <View style={styles.freeCell}>
              {row.free === 'yes' ? (
                <Icon {...icons.check} size={14} weight="semibold" color={ink.soft} />
              ) : (
                <Text style={styles.tableTry}>{row.free === 'try' ? '1 try' : '—'}</Text>
              )}
            </View>
            <View style={styles.plusCell}>
              {row.plus ? (
                <Text style={styles.tablePlus}>{row.plus}</Text>
              ) : (
                <Icon {...icons.check} size={14} weight="bold" color={ink.white} />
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
    q: 'Can I cancel anytime?',
    a: `Yes, in ${storeName === 'google' ? 'Google Play' : 'your Apple Account'}. Plus runs to the end of what you paid for.`,
  },
  { q: 'What happens to my programs if I stop?', a: 'They stay. Everything Plus made is yours, as ordinary templates.' },
  {
    q: 'What does the AI see?',
    a: 'Only your training: goal, exercises, sets and dates, and what you paste. Never your name, email or heart rate.',
  },
  {
    q: 'Is there a limit?',
    a: `${PLUS_MONTHLY} programs or reviews a month: each program built or pasted, and each Weekly Review, is one. A review every week uses 4 or 5.`,
  },
];

function Questions() {
  return (
    <View style={styles.tableBlock}>
      <Text accessibilityRole="header" style={styles.blockTitle}>
        Questions
      </Text>
      {questions.map(({ q, a }, i) => (
        <View key={q} style={[styles.question, i > 0 && styles.tableRule]}>
          <Text style={styles.questionTitle}>{q}</Text>
          <Text style={styles.questionAnswer}>{a}</Text>
        </View>
      ))}
    </View>
  );
}

/** The two plans, the year first, priced as the person's store prices them. */
export function PlanPicker({
  products,
  chosen,
  onChoose,
  disabled,
}: {
  products: Record<PlusProduct, StoreProduct> | null;
  chosen: PlusProduct;
  onChoose: (product: PlusProduct) => void;
  disabled?: boolean;
}) {
  const yearly = products?.['dailygoals.plus.yearly'];
  const monthly = products?.['dailygoals.plus.monthly'];
  const saving = yearly && monthly ? Math.floor((1 - yearly.price / (monthly.price * 12)) * 100) : 0;
  return (
    <View style={styles.plans}>
      <Plan
        title="Yearly"
        badge={saving >= 5 ? `Save ${saving}%` : undefined}
        price={yearly?.displayPrice}
        per="a year"
        note={yearly?.monthlyPrice ? `${yearly.monthlyPrice} a month` : undefined}
        chosen={chosen === 'dailygoals.plus.yearly'}
        onPress={() => onChoose('dailygoals.plus.yearly')}
        disabled={disabled}
      />
      <Plan
        title="Monthly"
        price={monthly?.displayPrice}
        per="a month"
        note="Billed monthly"
        chosen={chosen === 'dailygoals.plus.monthly'}
        onPress={() => onChoose('dailygoals.plus.monthly')}
        disabled={disabled}
      />
    </View>
  );
}

function Plan({
  title,
  badge,
  price,
  per,
  note,
  chosen,
  onPress,
  disabled,
}: {
  title: string;
  badge?: string;
  price?: string;
  per: string;
  note?: string;
  chosen: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      accessibilityLabel={price ? `${title}, ${price} ${per}${note ? `, ${note}` : ''}` : title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.plan,
        chosen ? styles.planChosen : styles.planOther,
        { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}>
      <View style={styles.planHead}>
        <Text style={styles.planTitle}>{title}</Text>
        {badge && (
          <View style={[styles.saving, { backgroundColor: c.gradient.low }]}>
            <Text style={[styles.savingText, { color: c.accentFill }]}>{badge.toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.planSpace} />
        <View style={[styles.radio, chosen && styles.radioOn]}>
          {chosen && <Icon {...icons.check} size={11} weight="heavy" color={c.gradient.base} />}
        </View>
      </View>
      {price ? (
        <Text style={styles.planPrice} numberOfLines={1} adjustsFontSizeToFit>
          {price} <Text style={styles.planPer}>{per}</Text>
        </Text>
      ) : (
        <View style={styles.planPriceBone}>
          <Bone width="70%" height={18} />
        </View>
      )}
      <Text style={styles.planNote} numberOfLines={1}>
        {note ?? ' '}
      </Text>
    </Pressable>
  );
}

/** The white pill that buys. */
export function SubscribeButton({ title, busy, onPress }: { title: string; busy: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.subscribe,
        { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}>
      {busy ? (
        <ActivityIndicator color={c.gradient.base} />
      ) : (
        <Text style={[styles.subscribeText, { color: c.gradient.base }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontSize: 13, fontWeight: '700', letterSpacing: 1.4 },
  headline: { color: ink.white, fontWeight: '700' },
  center: { textAlign: 'center' },
  body: { color: ink.soft, fontSize: 17, lineHeight: 24 },
  badge: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pointText: { flex: 1, gap: 1 },
  pointTitle: { color: ink.white, fontSize: 17, fontWeight: '600' },
  pointDetail: { color: ink.soft, fontSize: 15 },
  features: { alignSelf: 'stretch', paddingVertical: 4 },
  feature: { paddingHorizontal: 16, paddingVertical: 12 },
  // From the text's edge: the row's padding, the badge and the gap after it.
  featureRule: { height: StyleSheet.hairlineWidth, backgroundColor: ink.edge, marginLeft: 16 + 32 + 14 },
  bone: { borderRadius: 4, backgroundColor: ink.bone },
  glass: {
    backgroundColor: ink.glass,
    borderColor: ink.edge,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    borderCurve: 'continuous',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: ink.edge,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipDot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { color: ink.white, fontSize: 15 },
  tiles: { flexDirection: 'row', gap: 6 },
  tile: {
    flex: 1,
    aspectRatio: 0.9,
    borderRadius: 8,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileOn: { backgroundColor: 'rgba(255,255,255,0.92)' },
  tileOff: { backgroundColor: 'rgba(255,255,255,0.08)' },
  tileDay: { fontSize: 11, fontWeight: '700' },
  tileName: { fontSize: 9, fontWeight: '700' },
  bars: { gap: 9 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barName: { width: 82, color: ink.soft, fontSize: 13 },
  barNameShort: { color: ink.white, fontWeight: '600' },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.10)', overflow: 'hidden' },
  barRange: {
    position: 'absolute',
    left: `${(10 / 16) * 100}%`,
    width: `${(4 / 16) * 100}%`,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  barFill: { height: 6, borderRadius: 3 },
  barSets: { width: 20, textAlign: 'right', color: ink.soft, fontSize: 13, fontVariant: ['tabular-nums'] },
  stack: { height: 330, marginHorizontal: spacing.md, marginBottom: spacing.sm },
  stackCard: { position: 'absolute', width: '62%', padding: 14, gap: 12, backgroundColor: 'rgba(40,12,22,0.72)' },
  stackLeft: { left: -4, top: 54, transform: [{ rotate: '-7deg' }] },
  stackRight: { right: -4, top: 26, transform: [{ rotate: '6deg' }] },
  stackHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stackTitle: { color: ink.white, fontSize: 15, fontWeight: '600' },
  stackNote: { color: ink.soft, fontSize: 12 },
  stackFront: {
    position: 'absolute',
    left: '7%',
    right: '7%',
    top: 132,
    borderRadius: 24,
    borderCurve: 'continuous',
    padding: 18,
    gap: 6,
    borderColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
  },
  frontNote: { color: 'rgba(255,255,255,0.8)', fontSize: 14, marginBottom: 34 },
  frontTitle: { color: ink.white, fontSize: 30, fontWeight: '700', letterSpacing: -0.8, marginBottom: 6 },
  mono: { color: ink.soft, fontSize: 12, lineHeight: 17, fontFamily: 'Menlo' },
  hero: { gap: spacing.lg },
  heroPicture: { gap: 14, paddingHorizontal: spacing.md },
  titleBlock: { gap: 10, paddingHorizontal: spacing.lg },
  points: { gap: 18, paddingHorizontal: spacing.lg },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dayCard: { flexBasis: '47%', flexGrow: 1, padding: 14, gap: 9, minHeight: 92 },
  dayHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  dayTitle: { flex: 1, fontSize: 13, fontWeight: '700', letterSpacing: 1 },
  dayDot: { width: 6, height: 6, borderRadius: 3 },
  changes: { gap: 10 },
  change: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14, gap: 12 },
  changeText: { flex: 1, gap: 10 },
  changeTitle: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  changeCircle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: ink.faint },
  quote: { padding: 16, gap: 8 },
  quoteTitle: { color: ink.white, fontSize: 16, fontWeight: '600' },
  story: { gap: 56, paddingTop: 56 },
  section: { gap: spacing.lg },
  sectionText: { gap: 10, paddingHorizontal: spacing.lg },
  sectionTitle: { color: ink.white, fontSize: 28, lineHeight: 32, fontWeight: '700', letterSpacing: -0.7 },
  storyCard: { marginHorizontal: spacing.md, padding: 16, gap: 16 },
  storyChanges: { gap: 8 },
  storyChange: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  storyChangeText: { color: ink.white, fontSize: 14 },
  pasteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: spacing.md },
  note: {
    flex: 0.9,
    padding: 12,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: '#F3EEE6',
    transform: [{ rotate: '-2deg' }],
  },
  noteText: { color: '#2B2520', fontSize: 11, lineHeight: 16, fontFamily: 'Menlo' },
  result: { flex: 1.1, padding: 12, gap: 6 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  resultName: { flex: 1, color: ink.white, fontSize: 13, fontWeight: '600' },
  resultSets: { color: ink.soft, fontSize: 12, fontVariant: ['tabular-nums'] },
  resultNote: { fontSize: 11, marginTop: 2 },
  tableBlock: { gap: spacing.md, paddingHorizontal: spacing.md },
  blockTitle: {
    color: ink.white,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.7,
    paddingHorizontal: spacing.sm,
  },
  table: { borderRadius: 20, borderCurve: 'continuous', backgroundColor: ink.glass },
  plusColumn: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 92, borderRadius: 20, borderCurve: 'continuous' },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingLeft: 14 },
  tableRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.edge },
  tableName: { flex: 1, color: ink.white, fontSize: 15 },
  tableHead: { color: ink.soft, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  freeCell: { width: 64, alignItems: 'center' },
  plusCell: { width: 92, alignItems: 'center' },
  tableTry: { color: ink.faint, fontSize: 13 },
  tablePlus: { color: ink.white, fontSize: 13, fontWeight: '700' },
  question: { gap: 6, paddingVertical: 16, paddingHorizontal: spacing.sm },
  questionTitle: { color: ink.white, fontSize: 17, fontWeight: '600' },
  questionAnswer: { color: ink.soft, fontSize: 15, lineHeight: 21 },
  plans: { flexDirection: 'row', gap: 10 },
  plan: { flex: 1, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  planChosen: { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.92)' },
  planOther: { backgroundColor: ink.glass, borderWidth: 1.5, borderColor: ink.edge },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 22 },
  planTitle: { color: ink.white, fontSize: 15, fontWeight: '600' },
  planSpace: { flex: 1 },
  saving: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  savingText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: ink.faint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: ink.white, borderColor: ink.white },
  planPrice: { color: ink.white, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  planPer: { color: ink.soft, fontSize: 14, fontWeight: '500', letterSpacing: 0 },
  planPriceBone: { height: 29, justifyContent: 'center' },
  planNote: { color: ink.faint, fontSize: 12 },
  subscribe: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: ink.white,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 30px rgba(255,255,255,0.12)',
  },
  subscribeText: { fontSize: 17, fontWeight: '600' },
});
