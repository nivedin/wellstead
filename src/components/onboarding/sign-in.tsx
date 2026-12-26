import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppleButton } from '@/components/apple-button';
import { GoogleButton } from '@/components/google-button';
import { Icon } from '@/components/icon';
import { LegalNotice } from '@/components/legal';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { signInProviders } from '@/lib/account';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { Provider } from '@/lib/sync-protocol';

/** How far they follow the phone's text size: Apple's own button doesn't at all. */
const GROWS = 1.2;
const TALL = 56;

type Props = {
  /** The one that's signing in. */
  busy: Provider | null;
  /** What went wrong the last time. */
  failed: string | null;
  onPress: (provider: Provider) => void;
};

/** What there is to sign in with, and what that agrees to. */
export function SignInButtons({ busy, failed, onPress }: Props) {
  const c = useColors();
  const paper = usePaper();
  // Google's grows with the text size, and Apple's keeps to its height.
  const [height, setHeight] = useState(TALL);
  return (
    <View style={styles.all}>
      <View accessibilityLiveRegion="polite">
        {failed !== null && (
          <Animated.View entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.failed}>
            <Icon ios="exclamationmark.triangle.fill" android="error" size={16} color={c.destructive} />
            <Text style={[styles.failedText, { color: paper.ink }]}>{failed}</Text>
          </Animated.View>
        )}
      </View>
      {signInProviders.includes('google') && (
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <GoogleButton
            dark={paper.dark}
            busy={busy === 'google'}
            maxFontSizeMultiplier={GROWS}
            onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}
            onPress={() => onPress('google')}
            style={styles.button}
          />
        </View>
      )}
      {signInProviders.includes('apple') && (
        <View pointerEvents={busy ? 'none' : 'auto'}>
          <AppleButton dark={paper.dark} busy={busy === 'apple'} height={height} onPress={() => onPress('apple')} />
        </View>
      )}
      <LegalNotice maxFontSizeMultiplier={GROWS} colors={{ text: paper.dim, link: paper.ink }} style={styles.legal} />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12 },
  button: { minHeight: TALL },
  legal: { marginTop: -4 },
  failed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  failedText: { fontSize: 15, fontWeight: '600' },
});
