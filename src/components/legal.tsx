import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ColorValue,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { FormGroup, FormRow } from '@/components/form';
import { useColors } from '@/constants/theme';
import { legal } from '@/lib/account';

/**
 * What signing in agrees to, under the sign-in buttons. Each name opens its page.
 * `colors` are the notice's and its links', where the page's own wouldn't show.
 */
export function LegalNotice({
  style,
  colors,
  maxFontSizeMultiplier,
}: {
  style?: StyleProp<TextStyle>;
  colors?: { text: ColorValue; link: ColorValue };
  /** How far it follows the text size. */
  maxFontSizeMultiplier?: number;
}) {
  const c = useColors();
  const link = (title: string, url: string) => (
    <Text
      accessibilityRole="link"
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      onPress={() => Linking.openURL(url)}
      style={[styles.link, { color: colors?.link ?? c.text }]}>
      {title}
    </Text>
  );
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[styles.notice, { color: colors?.text ?? c.textSecondary }, style]}>
      By continuing, you agree to the {link('Terms', legal.terms)} and {link('Privacy\u00A0Policy', legal.privacy)}.
    </Text>
  );
}

/** Settings' rows for the two pages, there whether or not anyone is signed in. */
export function LegalRows() {
  const row = (label: string, url: string, separator?: boolean) => (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(url)}>
      {({ pressed }) => (
        <View style={{ opacity: pressed ? 0.6 : 1 }}>
          <FormRow label={label} separator={separator} />
        </View>
      )}
    </Pressable>
  );
  return (
    <FormGroup>
      {row('Privacy Policy', legal.privacy)}
      {row('Terms', legal.terms, true)}
    </FormGroup>
  );
}

const styles = StyleSheet.create({
  notice: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  link: { fontWeight: '600', textDecorationLine: 'underline' },
});
