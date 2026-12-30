import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { SHEET_SCALE } from '@/components/sheet';
import { words } from '@/components/tabs/parts';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { useNightAccent } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import { PLUS_MONTHLY, REVIEWS_MONTHLY } from '@/lib/plus-protocol';
import { stepsSource } from '@/lib/steps';
import { storeName } from '@/lib/store';

const rows: { name: string; free: 'yes' | 'try' | 'no'; plus?: string }[] = [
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

/** The table's narrow columns stay as they are for longer than its words do. */
const CELL_SCALE = 1.15;

/** What's free beside what Plus adds, and the questions people ask. */
export function Compare({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const paper = usePaper();
  const { text: accent } = useNightAccent();
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.line };
  return (
    <TabSheet
      visible={visible}
      onClose={onClose}
      title="Free and Plus"
      footer={
        <View style={styles.footer}>
          <GoButton kind="done" title="Done" onPress={onClose} />
        </View>
      }>
      <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={CELL_SCALE} style={[styles.cell, styles.of, { color: paper.dim }]}>
          Free
        </Text>
        <Text maxFontSizeMultiplier={CELL_SCALE} style={[styles.cell, styles.of, { color: paper.ink }]}>
          Plus
        </Text>
      </View>
      {rows.map(({ name, free, plus }, i) => (
        <View
          key={name}
          accessible
          accessibilityLabel={`${name}: free, ${free === 'yes' ? 'yes' : free === 'try' ? 'one try' : 'no'}; Plus, ${plus ?? 'yes'}`}
          style={[styles.row, i > 0 && line]}>
          <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, styles.name, { color: paper.ink }]}>
            {name}
          </Text>
          <View style={styles.cell}>
            {free === 'yes' ? (
              <Icon ios="checkmark" android="check" size={14} weight="semibold" color={paper.dim} />
            ) : (
              <Text maxFontSizeMultiplier={CELL_SCALE} style={[styles.try, { color: paper.dim }]}>
                {free === 'try' ? '1 try' : '—'}
              </Text>
            )}
          </View>
          <View style={styles.cell}>
            {plus ? (
              <Text maxFontSizeMultiplier={CELL_SCALE} style={[styles.much, { color: paper.ink }]}>
                {plus}
              </Text>
            ) : (
              <Icon ios="checkmark" android="check" size={14} weight="bold" color={accent} />
            )}
          </View>
        </View>
      ))}
      <View style={styles.questions}>
        {questions.map(({ q, a }, i) => (
          <Question key={q} q={q} a={a} style={i > 0 && line} />
        ))}
      </View>
    </TabSheet>
  );
}

function Question({ q, a, style }: { q: string; a: string; style: false | { borderTopWidth: number; borderTopColor: string } }) {
  const paper = usePaper();
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.question, pressed && styles.pressed]}>
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, styles.name, { color: paper.ink }]}>
          {q}
        </Text>
        <View style={open && styles.turned}>
          <Icon ios="chevron.down" android="keyboard_arrow_down" size={14} weight="semibold" color={paper.dim} />
        </View>
      </Pressable>
      {open && (
        <Animated.Text entering={fadeIn(200)} maxFontSizeMultiplier={SHEET_SCALE} style={[styles.answer, { color: paper.dim }]}>
          {a}
        </Animated.Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', height: 34, marginTop: 10 },
  of: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingVertical: 6 },
  name: { flex: 1 },
  cell: { width: 56, alignItems: 'center' },
  try: { fontSize: 15 },
  much: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  questions: { marginTop: 26 },
  question: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8 },
  turned: { transform: [{ rotate: '180deg' }] },
  answer: { fontSize: 15, lineHeight: 21, letterSpacing: -0.1, paddingBottom: 16 },
  footer: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
  pressed: { opacity: 0.55 },
});
