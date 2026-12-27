import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from './icon';
import { usePaper } from './one/paper';
import { PressScale } from './press-scale';

/** How tall it is, under the status bar. */
export const BARE_HEAD = 48;

type HeadButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** In the system's own header, which puts it in a round of glass with room of its own. */
  native?: boolean;
};

/** An icon at either end of the bar, large enough to hit. */
export function HeadButton({ icon, label, onPress, native }: HeadButtonProps) {
  return (
    <PressScale scale={0.9} accessibilityLabel={label} onPress={onPress} hitSlop={native ? 8 : undefined}>
      <HeadIcon icon={icon} native={native} />
    </PressScale>
  );
}

/** The icon alone, for a menu to be opened from. */
export function HeadIcon({ icon, native }: Pick<HeadButtonProps, 'icon' | 'native'>) {
  const paper = usePaper();
  return (
    <View style={native ? styles.native : styles.button}>
      <Icon {...icon} size={20} weight="medium" color={paper.dim} />
    </View>
  );
}

type Props = {
  title?: string;
  onClose: () => void;
  /** It goes back to the page this was opened from, rather than out. */
  back?: boolean;
  right?: ReactNode;
};

/** A way out, what this is, and one more thing, over a page that goes under it as it scrolls. */
export function BareHead({ title, onClose, back, right }: Props) {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.head,
        {
          paddingTop: insets.top,
          experimental_backgroundImage: `linear-gradient(${paper.page} 86%, ${paper.page}00)`,
        },
      ]}>
      {back ? (
        <HeadButton icon={{ ios: 'chevron.left', android: 'arrow_back' }} label="Back" onPress={onClose} />
      ) : (
        <HeadButton icon={{ ios: 'xmark', android: 'close' }} label="Close" onPress={onClose} />
      )}
      <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.title, { color: paper.ink }]}>
        {title}
      </Text>
      {right ?? <View style={styles.button} />}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  button: { width: 48, height: BARE_HEAD, alignItems: 'center', justifyContent: 'center' },
  native: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },
});
