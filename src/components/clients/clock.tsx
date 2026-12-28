import { StyleSheet, Text } from 'react-native';

import { words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { Client } from '@/db/clients';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { useSeconds } from '@/lib/one/use-seconds';
import { formatDuration } from '@/lib/units';

type Props = Pick<Client, 'training_since' | 'rest_ends_at'> & { large?: boolean };

/** What's left of a client's rest, or else for how long they've been training. */
export function TrainingClock({ training_since: since, rest_ends_at: endsAt, large = false }: Props) {
  const c = useColors();
  const resting = endsAt !== null;
  return (
    <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, large && styles.large, { color: c.accent }]}>
      {formatDuration(useSeconds(resting ? endsAt : since, resting))}
    </Text>
  );
}

const styles = StyleSheet.create({ large: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6 } });
