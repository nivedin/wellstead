import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication';
import { ActivityIndicator, StyleSheet, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { fadeIn, fadeOut } from '@/lib/motion';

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
