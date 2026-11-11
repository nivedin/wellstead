import { StyleSheet, TextInput, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';

const Input = Animated.createAnimatedComponent(TextInput);

/**
 * Text that follows a value as it changes on the UI thread, such as a reading under a moving
 * ruler: no render in between. `initial` is what it shows first. It keeps its size at any text
 * size, so give it one that fits.
 */
export function LiveText({
  text,
  initial,
  style,
}: {
  text: SharedValue<string>;
  initial: string;
  style?: StyleProp<TextStyle>;
}) {
  // A text input is the one native text whose content can be set without rendering.
  const animatedProps = useAnimatedProps(() => ({ text: text.get(), defaultValue: text.get() }) as object);
  return (
    <Input
      editable={false}
      pointerEvents="none"
      importantForAccessibility="no"
      accessibilityElementsHidden
      allowFontScaling={false}
      underlineColorAndroid="transparent"
      defaultValue={initial}
      animatedProps={animatedProps}
      style={[styles.text, style]}
    />
  );
}

const styles = StyleSheet.create({
  text: { padding: 0, margin: 0, textAlign: 'center', includeFontPadding: false },
});
