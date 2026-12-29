import { useEffect, type ComponentRef, type RefObject } from 'react';
import { AppState, Keyboard, type TextInput } from 'react-native';

/** A sheet's window is gone well within this. */
const SOON = 500;

/**
 * Brings the keys up for a field that has the cursor from the start. On Android a sheet is a window of its own, and a
 * page opened as one goes is there before its own window has the phone's attention back: the keys it asks for don't
 * come, so they're asked for once more then.
 */
export function useKeysUp(input: RefObject<ComponentRef<typeof TextInput> | null>, asked: boolean): void {
  useEffect(() => {
    if (!asked || process.env.EXPO_OS !== 'android') return;
    const back = AppState.addEventListener('focus', () => {
      back.remove();
      if (Keyboard.isVisible() || !input.current?.isFocused()) return;
      input.current.blur();
      input.current.focus();
    });
    const late = setTimeout(() => back.remove(), SOON);
    return () => {
      clearTimeout(late);
      back.remove();
    };
  }, [input, asked]);
}
