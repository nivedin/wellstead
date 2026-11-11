import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { FormGroup, FormRow } from '@/components/form';
import { useColors } from '@/constants/theme';
import { legal } from '@/lib/account';

/** What signing in agrees to, under a Continue with Google button. Each name opens its page. */
export function LegalNotice({ style }: { style?: StyleProp<TextStyle> }) {
  const c = useColors();
  const link = (title: string, url: string) => (
    <Text accessibilityRole="link" onPress={() => Linking.openURL(url)} style={[styles.link, { color: c.text }]}>
      {title}
    </Text>
  );
  return (
    <Text style={[styles.notice, { color: c.textSecondary }, style]}>
      By continuing, you agree to the {link('Terms', legal.terms)} and {link('Privacy Policy', legal.privacy)}.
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
