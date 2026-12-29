import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { useToProfile } from '@/components/glide/to-profile';
import { Icon, type IconName } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { EDGE } from './parts';

/** The top line of a tab: its name, and what else it opens. `top` is the status bar's height. */
export function TabHead({ title, top, children }: { title: string; top: number; children: ReactNode }) {
  const paper = usePaper();
  return (
    <View style={[styles.head, { top: top + 1 }]}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        // iOS takes no least size, and would make a long name tiny: that's cut short.
        adjustsFontSizeToFit={title.length <= 38}
        minimumFontScale={0.8}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.title, { color: paper.ink }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

type HeadButtonProps = { icon: IconName; label: string; onPress: () => void; ref?: Ref<ComponentRef<typeof View>> };

export function HeadButton({ icon, label, onPress, ref }: HeadButtonProps) {
  const paper = usePaper();
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Icon {...icon} size={23} color={paper.ink} />
    </Pressable>
  );
}

const FACE = 38;
/** How much of the top's right it takes. */
export const ME = 12 + FACE + EDGE;

/** Whose all of it is, at the top right of a tab, up to the side of the screen. It opens Profile. */
export function MeButton() {
  const open = useToProfile();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile"
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={open}
      style={({ pressed }) => [styles.me, pressed && styles.pressed]}>
      <Avatar size={FACE} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { position: 'absolute', left: EDGE, right: 0, height: 48, flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.44 },
  button: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center', opacity: 0.82 },
  me: { width: ME, height: 48, paddingLeft: 12, justifyContent: 'center' },
  pressed: { opacity: 0.45 },
});
