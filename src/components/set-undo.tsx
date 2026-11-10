import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeypadOpen } from '@/components/keypad';
import { UndoPill } from '@/components/undo-pill';
import { spacing } from '@/constants/theme';

/**
 * Undo for a set that was swiped away, on a page with a keypad. Render it inside the `KeypadArea`:
 * it sits just above the keypad when that's open, the bottom inset otherwise, and `above`, the
 * height of anything else docked there.
 */
export function SetUndo({ above = 0 }: { above?: number }) {
  const insets = useSafeAreaInsets();
  const keypadOpen = useKeypadOpen();
  return <UndoPill bottom={above + (keypadOpen ? 0 : insets.bottom) + spacing.md} />;
}
