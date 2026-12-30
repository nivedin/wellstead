import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppleButton } from '@/components/apple-button';
import { GoogleButton } from '@/components/google-button';
import { Icon } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { usePaper } from '@/components/one/paper';
import { signInProviders } from '@/lib/account';
import { fadeIn, fadeOut } from '@/lib/motion';
import { GO, type Page } from '@/lib/onboarding/layout';
import type { DataSummary, Provider } from '@/lib/sync-protocol';

import { TEXT_SCALE } from '../leaf';

/** From one way to sign in to the next, and what's over them. */
const APART = 14;
const OVER = 22;
const ways = signInProviders;

/** What went wrong, where it's seen. */
export function Failed({ children }: { children: string | null }) {
  const paper = usePaper();
  return (
    <View accessibilityLiveRegion="polite" style={styles.failed}>
      {children !== null && (
        <Animated.View entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.failure}>
          <Icon ios="exclamationmark.triangle.fill" android="error" size={16} color="#FF6961" />
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.words, { color: paper.ink }]}>
            {children}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

/** What signing in agrees to, over the buttons for it. */
export function Agrees({ page, failed }: { page: Page; failed: string | null }) {
  const paper = usePaper();
  const { height, go, edge } = page;
  return (
    <View style={[styles.over, { left: edge, right: edge, bottom: height - go + (ways.length - 1) * (GO + APART) + OVER }]}>
      <Failed>{failed}</Failed>
      <LegalNotice maxFontSizeMultiplier={TEXT_SCALE} colors={{ text: 'rgba(255, 255, 255, 0.5)', link: paper.ink }} style={styles.legal} />
    </View>
  );
}

/** The ways to sign in there are, the last where the main button is. They come and go where they stand. */
export function Ways({ page, shown, busy, onPress }: { page: Page; shown: boolean; busy: Provider | null; onPress: (provider: Provider) => void }) {
  const { height, go, edge } = page;
  return (
    <Animated.View
      pointerEvents={shown ? 'box-none' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.ways,
        { left: edge, right: edge, bottom: height - go - GO },
        { opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: shown ? 260 : 140, transitionDelay: shown ? 260 : 0 },
      ]}>
      {ways.map((way) => (
        <View key={way} pointerEvents={busy ? 'none' : 'auto'} style={{ height: GO }}>
          {way === 'google' ? (
            // White where it's the main button.
            <GoogleButton dark={way !== ways.at(-1)} busy={busy === way} maxFontSizeMultiplier={TEXT_SCALE} onPress={() => onPress(way)} style={styles.google} />
          ) : (
            <AppleButton dark busy={busy === way} height={GO} onPress={() => onPress(way)} />
          )}
        </View>
      ))}
    </Animated.View>
  );
}

const held: { kind: keyof DataSummary; one: string; many: string }[] = [
  { kind: 'workouts', one: 'Workout', many: 'Workouts' },
  { kind: 'templates', one: 'Template', many: 'Templates' },
  { kind: 'weigh_ins', one: 'Weigh-In', many: 'Weigh-Ins' },
  { kind: 'drinks', one: 'Drink', many: 'Drinks' },
];

/** What their account holds. */
export function Held({ page, data, failed }: { page: Page; data: DataSummary; failed: string | null }) {
  const paper = usePaper();
  const { height, go, side } = page;
  return (
    <View style={[styles.over, { left: side, right: side, bottom: height - go + OVER }]}>
      <View style={styles.counts}>
        {held
          .filter(({ kind }) => data[kind] > 0)
          .map(({ kind, one, many }) => (
            <View key={kind} accessible style={styles.count}>
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.counted, { color: paper.ink }]}>
                {data[kind].toLocaleString()}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.what, { color: paper.dim }]}>
                {data[kind] === 1 ? one : many}
              </Text>
            </View>
          ))}
      </View>
      <Failed>{failed}</Failed>
    </View>
  );
}

const styles = StyleSheet.create({
  over: { position: 'absolute', gap: 12 },
  failed: { minHeight: 22, justifyContent: 'center' },
  failure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  words: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  legal: { fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
  ways: { position: 'absolute', gap: APART },
  google: { minHeight: GO },
  counts: { flexDirection: 'row', gap: 8 },
  count: { flex: 1 },
  counted: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.84, fontVariant: ['tabular-nums'] },
  what: { fontSize: 15, lineHeight: 20 },
});
