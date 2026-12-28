import { Pressable, StyleSheet } from 'react-native';

/** All of the page beside an open menu: a tap there closes the menu, and does nothing more. */
export function Beside({ onPress }: { onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onPress} style={styles.all} />;
}

const styles = StyleSheet.create({
  // On Android the gesture library looks through a view without a color, to whatever answers a tap behind it. Nobody sees this one.
  all: { ...StyleSheet.absoluteFill, backgroundColor: '#00000001' },
});
