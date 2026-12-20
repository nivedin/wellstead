import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { durationParts, formatVolume } from '@/lib/share-cards';

import {
  CARD_HEIGHT,
  CARD_WIDTH,
  CardText,
  Figure,
  INK,
  inter,
  Label,
  Lockup,
  recordsLabel,
  Shade,
  titleSize,
  type CardData,
} from './card-parts';

/** A photo picked for the card: kept only while the share screen is open. */
export type Photo = { uri: string; width: number; height: number };

/** Where the photo sits in the card, in card points: moved and zoomed by the share screen's gestures. */
export type PhotoFrame = { x: SharedValue<number>; y: SharedValue<number>; scale: SharedValue<number> };

/** The photo's size when it just covers the card, before any zoom. */
export function coverSize(photo: Photo): { width: number; height: number } {
  const aspect = photo.width / photo.height;
  return aspect > CARD_WIDTH / CARD_HEIGHT
    ? { width: CARD_HEIGHT * aspect, height: CARD_HEIGHT }
    : { width: CARD_WIDTH, height: CARD_WIDTH / aspect };
}

/**
 * The workout over a photo of the person's own, or over dark until one is picked. `control` picks
 * one: in the middle before, in the corner after, and left out of the picture.
 */
export function PhotoCard({
  data,
  photo,
  frame,
  control,
}: {
  data: CardData;
  photo: Photo | null;
  frame: PhotoFrame;
  control: ReactNode;
}) {
  const { summary, unit, accent } = data;
  const cover = photo && coverSize(photo);
  const framed = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.x.get() }, { translateY: frame.y.get() }, { scale: frame.scale.get() }],
  }));
  const stats: { label: string; parts: [string, string | null][] }[] = [
    { label: 'Time', parts: durationParts(summary.seconds) },
    ...(summary.volume_kg > 0
      ? [{ label: 'Volume', parts: [[formatVolume(summary.volume_kg, unit), unit]] as [string, string][] }]
      : []),
    { label: 'Sets', parts: [[String(summary.set_count), null]] },
  ];

  return (
    <View style={[styles.card, { backgroundColor: photo ? '#111111' : INK }]}>
      {photo && cover && (
        <Animated.View
          style={[
            styles.photo,
            {
              width: cover.width,
              height: cover.height,
              left: (CARD_WIDTH - cover.width) / 2,
              top: (CARD_HEIGHT - cover.height) / 2,
            },
            framed,
          ]}>
          <Image
            source={{ uri: photo.uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
      )}
      {photo && <Shade colors={['rgba(0, 0, 0, 0.6)', 'rgba(0, 0, 0, 0)']} height={150} style={styles.top} />}
      {photo && <Shade colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.84)']} height={360} style={styles.bottomShade} />}

      <View style={styles.brand}>
        <Lockup color="#FFFFFF" />
      </View>
      {control && <View style={photo ? styles.corner : styles.middle}>{control}</View>}

      <View style={styles.words}>
        {summary.record_count > 0 && (
          <View style={styles.pill}>
            <View style={[styles.dot, { backgroundColor: accent.dark }]} />
            <CardText style={[inter('600'), styles.pillText]}>{recordsLabel(summary.record_count)}</CardText>
          </View>
        )}
        <CardText
          style={[
            inter('800'),
            styles.name,
            { fontSize: titleSize(summary.name, 52), lineHeight: titleSize(summary.name, 52) * 1.02 },
          ]}
          numberOfLines={2}>
          {summary.name}
        </CardText>
        <View style={styles.stats}>
          {stats.map((stat) => (
            <View key={stat.label} style={styles.stat}>
              <Label color="rgba(255, 255, 255, 0.72)">{stat.label}</Label>
              <Figure parts={stat.parts} size={26} unitColor="rgba(255, 255, 255, 0.82)" />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, overflow: 'hidden' },
  photo: { position: 'absolute' },
  top: { top: 0 },
  bottomShade: { bottom: 0 },
  brand: { position: 'absolute', left: 24, top: 26 },
  corner: { position: 'absolute', right: 12, top: 12 },
  middle: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { position: 'absolute', left: 24, right: 24, bottom: 30 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 11, color: '#FFFFFF' },
  name: { marginTop: 12, color: '#FFFFFF', letterSpacing: -2 },
  stats: { flexDirection: 'row', gap: 30, marginTop: 20 },
  stat: { gap: 6 },
});
