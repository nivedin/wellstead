import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { headerIcon } from '@/components/tap-target';
import { useColors } from '@/constants/theme';

/**
 * The workout's microphone, in its header while Voice Logging is on: listening, with a spark for what does the
 * hearing, or paused for this workout. A tap switches between them.
 */
export function VoiceButton({ paused, onPress }: { paused: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Voice Logging"
      accessibilityState={{ checked: !paused }}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}>
      {paused ? (
        <Icon ios="mic.slash" android="mic_off" color={c.textSecondary} />
      ) : (
        <View>
          <Icon ios="mic.fill" android="mic" color={c.accent} />
          <View style={styles.spark}>
            <Icon ios="sparkle" android="auto_awesome" size={11} color={c.accent} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { ...headerIcon, alignItems: 'center' },
  spark: { position: 'absolute', top: -4, right: -7 },
});
