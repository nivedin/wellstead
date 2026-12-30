import * as Haptics from 'expo-haptics';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { legal } from '@/lib/account';
import { plusOf, type Page } from '@/lib/onboarding/layout';
import type { Spot } from '@/lib/onboarding/pieces';
import type { AiKind } from '@/lib/plus-protocol';
import { plusFeatures } from '@/lib/plus-words';
import { storeWords } from '@/lib/store';

import { Pictures } from './pictures';
import { Prices } from './prices';
import type { Shop } from './use-shop';

type Props = {
  page: Page;
  spot: Spot;
  /** There are pieces, which the pictures are made of. */
  drawn: boolean;
  feature: AiKind;
  acts: boolean;
  days: readonly number[];
  onFeature: (kind: AiKind) => void;
  shop: Shop;
  /** It's at something, and that's finding what they've bought before. */
  busy: boolean;
  restores: boolean;
  onRestore: () => void;
  onCompare: () => void;
};

/** What Plus is and what it costs, between the page's title and its main button. */
export function Offer({ page, spot, drawn, feature, acts, days, onFeature, shop, busy, restores, onRestore, onCompare }: Props) {
  const paper = usePaper();
  const { side, edge, text, width } = page;
  const { products, plans, picked, pick } = shop;
  const priced = plans.length !== 1;
  const { names, prices, links } = plusOf(page, priced);
  return (
    <>
      {drawn && <Pictures page={page} spot={spot} feature={feature} acts={acts} days={days} />}
      <View accessibilityRole="radiogroup" accessibilityLabel="What Plus adds" style={[styles.placed, { top: names.top, left: side, right: side }]}>
        {plusFeatures.map(({ kind, name, does }) => {
          const shown = kind === feature;
          return (
            <Pressable
              key={kind}
              accessibilityRole="radio"
              accessibilityState={{ checked: shown }}
              accessibilityLabel={`${name}. ${does}`}
              onPress={() => {
                Haptics.selectionAsync();
                onFeature(kind);
              }}
              style={({ pressed }) => [styles.name, { height: names.row }, pressed && styles.pressed]}>
              <Animated.Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[
                  styles.title,
                  { fontSize: names.size, lineHeight: names.size * 1.3, letterSpacing: -0.022 * names.size },
                  { color: shown ? paper.ink : paper.faint, transitionProperty: 'color', transitionDuration: 300 },
                ]}>
                {name}
              </Animated.Text>
            </Pressable>
          );
        })}
      </View>
      {products === null ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.placed, styles.failed, { top: prices.top, height: Math.max(prices.tall, FAILED), left: side, right: side }]}>
          <Text allowFontScaling={false} style={[styles.words, { fontSize: 17 * text, lineHeight: 23 * text, color: paper.dim }]}>
            Couldn’t reach {storeWords.store}.
          </Text>
        </View>
      ) : (
        priced && (
          <View style={[styles.placed, { top: prices.top, left: edge, right: edge }]}>
            <Prices plans={plans} products={products} picked={picked} width={width - 2 * edge} height={prices.tall} text={text} disabled={busy} onPick={pick} />
          </View>
        )
      )}
      <View style={[styles.placed, styles.links, { top: links.top, height: links.tall, left: side - LINK }]}>
        <Link title="Compare" text={text} disabled={busy} button onPress={onCompare} />
        <Link title={restores ? 'Restoring…' : 'Restore'} text={text} disabled={busy} button onPress={onRestore} />
        <Link title="Terms" text={text} onPress={() => Linking.openURL(legal.terms)} />
        <Link title="Privacy" text={text} onPress={() => Linking.openURL(legal.privacy)} />
      </View>
    </>
  );
}

/** What a link has round its word, to be touched by; and what says that the store can't be reached, where there are no prices. */
const LINK = 11;
const FAILED = 28;

type LinkProps = { title: string; text: number; button?: boolean; disabled?: boolean; onPress: () => void };

function Link({ title, text, button = false, disabled = false, onPress }: LinkProps) {
  return (
    <Pressable
      accessibilityRole={button ? 'button' : 'link'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text allowFontScaling={false} style={{ fontSize: 13 * text, lineHeight: 18 * text, color: 'rgba(255, 255, 255, 0.5)' }}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  placed: { position: 'absolute' },
  pressed: { opacity: 0.6 },
  name: { justifyContent: 'center' },
  title: { fontWeight: '600' },
  failed: { justifyContent: 'center' },
  words: { letterSpacing: -0.2 },
  links: { flexDirection: 'row' },
  link: { justifyContent: 'center', paddingHorizontal: LINK },
});
