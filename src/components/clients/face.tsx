import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { initials } from '@/lib/initials';

type Props = {
  /** Without one yet, it's nobody's. */
  name: string;
  size: number;
  /** They're training: a ring round it says so. */
  lit?: boolean;
  /** It's the one chosen of several. */
  chosen?: boolean;
};

/** Who a client is, in a circle: the letters their name starts with. Their name is beside it, so it isn't read out. */
export function Face({ name, size, lit = false, chosen = false }: Props) {
  const c = useColors();
  const paper = usePaper();
  const letters = initials(name);
  const ink = chosen ? paper.goInk : letters ? paper.ink : paper.faint;
  const ring = size > 40 ? 2.5 : 2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}>
      {lit && <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: ring, borderColor: c.accent }]} />}
      <View
        style={[
          styles.face,
          lit && { margin: ring * 2 },
          { borderRadius: size / 2, experimental_backgroundImage: chosen ? paper.go : FACE[paper.dark ? 'dark' : 'light'] },
        ]}>
        {letters ? (
          <Text
            allowFontScaling={false}
            style={[styles.letters, { fontSize: size * (letters.length > 1 ? 0.34 : 0.4), color: ink }]}>
            {letters}
          </Text>
        ) : (
          <Icon ios="person.fill" android="person" filled size={size * 0.44} color={ink} />
        )}
      </View>
    </View>
  );
}

/** Lit from over it, as the main button is. */
const FACE = { dark: 'linear-gradient(#3B3B40, #1D1D20)', light: 'linear-gradient(#FFFFFF, #DCDCE3)' };

const styles = StyleSheet.create({
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letters: { fontWeight: '700', letterSpacing: -0.3 },
});
