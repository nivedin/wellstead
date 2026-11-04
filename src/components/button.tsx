import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { radius, useColors } from '@/constants/theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'tinted' | 'plain' | 'destructive';
  size?: 'large' | 'small';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = 'primary', size = 'large', disabled, style }: Props) {
  const c = useColors();
  const background = { primary: c.accentFill, tinted: c.accentTint, plain: 'transparent', destructive: 'transparent' }[
    variant
  ];
  const color = { primary: c.onAccent, tinted: c.accent, plain: c.accent, destructive: c.destructive }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        size === 'small' ? styles.small : styles.large,
        { backgroundColor: background, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
        style,
      ]}>
      <Text style={[styles.title, size === 'small' && styles.smallTitle, { color }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  large: { height: 50, paddingHorizontal: 20 },
  small: { height: 32, paddingHorizontal: 14 },
  title: { fontSize: 17, fontWeight: '600' },
  smallTitle: { fontSize: 15 },
});
