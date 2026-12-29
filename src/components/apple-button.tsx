import { Canvas, Group, Path, Skia } from '@shopify/react-native-skia';
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication';
import { ActivityIndicator, StyleSheet, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { fadeIn, fadeOut } from '@/lib/motion';

/** Apple's logo on a 24-unit square, for a phone whose own symbols haven't got it. */
const logo = Skia.Path.MakeFromSVGString(
  'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
)!;

export function AppleMark({ size, color }: { size: number; color: string }) {
  if (process.env.EXPO_OS === 'ios') return <Icon ios="apple.logo" android="phone_iphone" size={size} color={color} />;
  return (
    <Canvas style={{ width: size, height: size }}>
      <Group transform={[{ scale: size / 24 }]}>
        <Path path={logo} color={color} />
      </Group>
    </Canvas>
  );
}

/** Apple's two colours for the button: white on a dark surface, black on a light one. */
const fills = { white: '#FFFFFF', black: '#000000' };

/**
 * "Continue with Apple", Apple's own button. iPhone only. `height` keeps it as tall as the sign-in
 * buttons beside it, and `dark` is for a dark surface in either theme, such as the gradient. While
 * `busy` a spinner on the same pill takes its place.
 */
export function AppleButton({
  onPress,
  busy = false,
  dark = false,
  height = 50,
  style,
}: {
  onPress: () => void;
  busy?: boolean;
  dark?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const scheme = useColorScheme();
  const white = dark || scheme === 'dark';
  const pill = { height, borderRadius: height / 2 };
  return (
    <View style={[{ height }, style]}>
      {/* The spinner and the button fade into each other; the button as a whole comes and goes at once. */}
      <LayoutAnimationConfig skipEntering skipExiting>
        {busy ? (
          <Animated.View
            key="busy"
            entering={fadeIn(150)}
            exiting={fadeOut(150)}
            accessible
            accessibilityLabel="Continue with Apple"
            accessibilityState={{ busy: true }}
            style={[styles.fill, styles.busy, pill, { backgroundColor: white ? fills.white : fills.black }]}>
            <ActivityIndicator color={white ? fills.black : fills.white} />
          </Animated.View>
        ) : (
          <Animated.View key="button" entering={fadeIn(150)} exiting={fadeOut(150)} style={styles.fill}>
            <AppleAuthenticationButton
              buttonType={AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={white ? AppleAuthenticationButtonStyle.WHITE : AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={height / 2}
              style={{ width: '100%', height }}
              onPress={onPress}
            />
          </Animated.View>
        )}
      </LayoutAnimationConfig>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  busy: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
});
