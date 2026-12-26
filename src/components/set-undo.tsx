import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeypadOpen } from '@/components/keypad';
import { UndoPill } from '@/components/undo-pill';
import { spacing } from '@/constants/theme';

/**
 * Undo for a set that was swiped away, on a page with a keypad. Render it inside the `KeypadArea`:
 * it sits just above the keypad when that's open, and the bottom inset otherwise.
 */
export function SetUndo() {
  const insets = useSafeAreaInsets();
  const keypadOpen = useKeypadOpen();
  return <UndoPill bottom={(keypadOpen ? 0 : insets.bottom) + spacing.md} />;
}
