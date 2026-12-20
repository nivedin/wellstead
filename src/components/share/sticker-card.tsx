import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { durationParts, formatVolume } from '@/lib/share-cards';
import { formatHoursMinutes } from '@/lib/units';

import { CardText, Figure, fitSize, inter, Lockup, type CardData } from './card-parts';

/** The workout's numbers on nothing, to lay over a photo of the person's own. */
export function StickerCard({ data }: { data: CardData }) {
  const { summary, unit } = data;
  const volume = summary.volume_kg > 0;
  const hero: [string, string | null][] = volume
    ? [[formatVolume(summary.volume_kg, unit), unit]]
    : durationParts(summary.seconds);
  const line = [
    volume && formatHoursMinutes(summary.seconds),
    `${summary.set_count} ${summary.set_count === 1 ? 'set' : 'sets'}`,
    summary.record_count > 0 && `${summary.record_count} ${summary.record_count === 1 ? 'record' : 'records'}`,
  ].filter((part): part is string => Boolean(part));

  return (
    <View style={styles.card}>
      <CardText style={[inter('700'), styles.name, styles.shadow]} numberOfLines={1}>
        {summary.name.toUpperCase()}
      </CardText>
      <View style={styles.shadowBox}>
        <Figure parts={hero} size={fitSize(hero.map((p) => p.join('')).join(' '), 80, 300)} unitColor="#FFFFFF" />
      </View>
      <View style={styles.line}>
        {line.map((part, i) => (
          <Fragment key={part}>
            {i > 0 && <View style={styles.rule} />}
            <CardText style={[inter('700'), styles.lineText, styles.shadow]}>{part}</CardText>
          </Fragment>
        ))}
      </View>
      <View style={styles.brand}>
        <Lockup color="#FFFFFF" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  name: { fontSize: 11, letterSpacing: 3.5, color: '#FFFFFF', marginBottom: 12 },
  shadow: { textShadowColor: 'rgba(0, 0, 0, 0.4)', textShadowRadius: 16, textShadowOffset: { width: 0, height: 1 } },
  shadowBox: { alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 },
  rule: { width: 1, height: 14, backgroundColor: 'rgba(255, 255, 255, 0.6)' },
  lineText: { fontSize: 15, color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  brand: { marginTop: 26 },
});
