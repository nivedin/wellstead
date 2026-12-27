import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';

type Props = { icon: IconName; label: string; onPress: () => void; on?: boolean; size?: number };

/** A round button over a photo, dark enough to be seen on any; white while it's `on`. */
export function RoundButton({ icon, label, onPress, on, size = 48 }: Props) {
  return (
    <PressScale
      scale={0.92}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      onPress={onPress}>
      <View
        style={[
          styles.button,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: on ? '#FFFFFF' : 'rgba(20, 20, 22, 0.62)' },
        ]}>
        <Icon {...icon} size={size * 0.42} weight="medium" color={on ? '#0B0B0C' : '#FFFFFF'} />
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({ button: { alignItems: 'center', justifyContent: 'center' } });
