import { StyleSheet, View } from 'react-native';

/** Nothing of its own: onboarding is drawn over all the screens, by the layout, and this is only what's under it. */
export default function OnboardingScreen() {
  return <View style={styles.page} />;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#000000' } });
