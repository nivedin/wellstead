import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { radius, useColors } from '@/constants/theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'tinted' | 'plain' | 'destructive' | 'neutral';
  size?: 'large' | 'small';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = 'primary', size = 'large', disabled, style }: Props) {
  const c = useColors();
  const background = {
    primary: c.accentFill,
    tinted: c.accentTint,
    plain: 'transparent',
    destructive: 'transparent',
    neutral: c.surface,
  }[variant];
  const color = { primary: c.onAccent, tinted: c.accent, plain: c.accent, destructive: c.destructive, neutral: c.text }[
    variant
  ];

  return (
    <PressScale
      disabled={disabled}
      onPress={onPress}
      scale={0.96}
      style={[
        styles.base,
        size === 'small' ? styles.small : styles.large,
        { backgroundColor: background, opacity: disabled ? 0.4 : 1 },
        style,
      ]}>
      <Text style={[styles.title, size === 'small' && styles.smallTitle, { color }]}>{title}</Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  large: { height: 50, paddingHorizontal: 20 },
  small: { height: 32, paddingHorizontal: 14 },
  title: { fontSize: 17, fontWeight: '600' },
  smallTitle: { fontSize: 15 },
});
