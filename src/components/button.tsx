import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { radius, useColors } from '@/constants/theme';

type Props = {
  title: string;
  onPress: () => void;
  /** `white` and `ghost` are for the gradient: a white pill, and white text alone. */
  variant?: 'primary' | 'tinted' | 'plain' | 'destructive' | 'neutral' | 'white' | 'ghost';
  size?: 'large' | 'small';
  disabled?: boolean;
  /**
   * For a small button in a navigation header, which only takes touches inside what it lays out:
   * the pill at its size, in a target 44pt high.
   */
  header?: boolean;
  style?: StyleProp<ViewStyle>;
  /** How far its title follows the text size. */
  maxFontSizeMultiplier?: number;
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'large',
  disabled,
  header,
  style,
  maxFontSizeMultiplier,
}: Props) {
  const c = useColors();
  const background = {
    primary: c.accentFill,
    tinted: c.accentTint,
    plain: 'transparent',
    destructive: 'transparent',
    neutral: c.surface,
    white: c.onAccent,
    ghost: 'transparent',
  }[variant];
  const color = {
    primary: c.onAccent,
    tinted: c.onTint,
    plain: c.accent,
    destructive: c.destructive,
    neutral: c.text,
    white: c.accentFill,
    ghost: c.onAccent,
  }[variant];

  const pill = [
    styles.base,
    size === 'small' ? styles.small : styles.large,
    { backgroundColor: background, opacity: disabled ? 0.4 : 1 },
    style,
  ];
  const label = (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[styles.title, size === 'small' && styles.smallTitle, { color }]}>
      {title}
    </Text>
  );

  if (header) {
    return (
      <PressScale disabled={disabled} onPress={onPress} scale={0.96} style={styles.header}>
        <View style={pill}>{label}</View>
      </PressScale>
    );
  }
  return (
    <PressScale
      disabled={disabled}
      onPress={onPress}
      scale={0.96}
      hitSlop={size === 'small' ? SLOP : undefined}
      style={pill}>
      {label}
    </PressScale>
  );
}

const SLOP = { top: 6, bottom: 6 };

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  // A least height, so a larger text size grows the button and isn't cut off by it.
  large: { minHeight: 50, paddingHorizontal: 20, paddingVertical: 12 },
  small: { minHeight: 32, paddingHorizontal: 14, paddingVertical: 6 },
  header: { minHeight: 44, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '600' },
  smallTitle: { fontSize: 15 },
});
