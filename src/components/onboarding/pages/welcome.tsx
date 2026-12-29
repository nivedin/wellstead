import { Pressable, StyleSheet, Text } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { canSignIn } from '@/lib/account';
import { welcomeOf, type Page } from '@/lib/onboarding/layout';

import { TEXT_SCALE } from '../leaf';

/** Something to be done from the top right of a page. */
export function Corner({ page, top, title, bright = false, disabled = false, onPress }: { page: Page; top: number; title: string; bright?: boolean; disabled?: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.corner, { top, right: page.side - 12, opacity: pressed ? 0.55 : disabled ? 0.4 : 1 }]}>
      <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.act, { color: bright ? paper.ink : paper.dim }]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** The app: its mark, its name and what it does. */
export function Welcome({ page, onSignIn }: { page: Page; onSignIn: () => void }) {
  const paper = usePaper();
  const { title, line } = welcomeOf(page);
  return (
    <>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1} style={[styles.name, { top: title, color: paper.ink }]}>
        Wellstead
      </Text>
      <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.line, { top: line, color: 'rgba(255, 255, 255, 0.69)' }]}>
        {'The workout tracker that\ntells you what to lift next'}
      </Text>
      {canSignIn && <Corner page={page} top={page.back} title="Sign In" bright onPress={onSignIn} />}
    </>
  );
}

const styles = StyleSheet.create({
  name: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 50, lineHeight: 56, fontWeight: '700', letterSpacing: -1.75 },
  line: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 20, lineHeight: 27, letterSpacing: -0.3 },
  corner: { position: 'absolute', minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  act: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
});
