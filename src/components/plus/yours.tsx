import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useNightAccent } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';
import { yoursOf, type Page } from '@/lib/onboarding/layout';
import { LIFETIME, type AiKind, type PlusStatus } from '@/lib/plus-protocol';
import { plusFeatures, renewalOf } from '@/lib/plus-words';
import { storeName } from '@/lib/store';

import type { StoreProducts } from './prices';

/** What each is for, or made from, in as few words as say it. */
const given: Record<AiKind, string> = {
  program: 'From four questions',
  workout: 'After each workout',
  photo: 'Of the gym’s board',
  review: 'What to change next',
  paste: 'From any text',
};

/** The rows come one after another, once the logo's nearly there. */
const COMES = { first: 500, apart: 100, takes: 450 };

type Props = {
  page: Page;
  /** Plus as they have it now. */
  status: PlusStatus;
  products: StoreProducts | null | undefined;
  /** What's said of building a program, where there's one they've been asked about. */
  program?: string;
  /** Opens one of the five: undefined where there's nothing to open yet. */
  opens?: (kind: AiKind) => (() => void) | undefined;
};

/** Plus, once it's theirs: what they've got. */
export function Yours({ page, status, products, program, opens }: Props) {
  const paper = usePaper();
  const { text: accent } = useNightAccent();
  const { side, text } = page;
  const { title, said, rows } = yoursOf(page);
  const { plus, renewing } = status;
  const life = plus?.product === LIFETIME;
  const paid = renewalOf(status, storeName, renewing && products?.[renewing.product]?.displayPrice);
  const large = { fontSize: title.size, lineHeight: title.line, letterSpacing: -0.035 * title.size };
  return (
    <>
      <Text accessibilityRole="header" allowFontScaling={false} style={[styles.title, large, { top: title.top, left: side, right: side, color: paper.ink }]}>
        {life ? 'Plus is yours,' : 'Welcome to'}
        {'\n'}
        <Text style={{ color: accent }}>{life ? 'for life.' : 'Plus.'}</Text>
      </Text>
      {paid !== null && (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={[
            styles.paid,
            { top: said, left: side, right: side, fontSize: 16 * text, lineHeight: 22 * text },
            renewing ? { color: paper.ink, fontWeight: '600' } : { color: 'rgba(255, 255, 255, 0.69)' },
          ]}>
          {paid}
        </Text>
      )}
      <View style={[styles.rows, { top: rows.top, left: side, right: side }]}>
        {plusFeatures.map(({ kind, name }, i) => {
          const open = opens?.(kind);
          const is = kind === 'program' && program !== undefined ? program : given[kind];
          return (
            <Animated.View key={kind} entering={fadeIn(COMES.takes).delay(COMES.first + i * COMES.apart)}>
              <Pressable
                accessible
                accessibilityRole={open && 'button'}
                accessibilityLabel={`${name}, ${is}`}
                disabled={!open}
                onPress={open}
                style={({ pressed }) => [styles.row, { height: rows.each }, pressed && styles.pressed]}>
                <Text allowFontScaling={false} style={[styles.name, { fontSize: 19 * text, lineHeight: 26 * text, color: paper.ink }]}>
                  {name}
                </Text>
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={[styles.is, { fontSize: 15 * text, lineHeight: 20 * text }]}>
                  {is}
                </Text>
                {/* One that can't be opened yet keeps in line with those that can. */}
                {opens && (
                  <View style={!open && styles.unseen}>
                    <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={paper.faint} />
                  </View>
                )}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  title: { position: 'absolute', fontWeight: '700' },
  paid: { position: 'absolute', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  rows: { position: 'absolute' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontWeight: '600', letterSpacing: -0.38, marginRight: 8 },
  is: { flex: 1, textAlign: 'right', color: 'rgba(255, 255, 255, 0.55)' },
  unseen: { opacity: 0 },
  pressed: { opacity: 0.6 },
});
