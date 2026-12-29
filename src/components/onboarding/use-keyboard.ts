import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { KeyboardState, useAnimatedKeyboard, useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** What a keyboard takes before one's been up: on iOS more where the screen has no button under it. */
const guess = (bottom: number) => (process.env.EXPO_OS === 'ios' ? (bottom > 0 ? 336 : 260) : 300);

/** The keyboard: how much of it is up now, and how tall it is once all of it is, over a screen with this under it. */
export function useKeyboard(bottom: number) {
  const info = useAnimatedKeyboard();
  const [tall, setTall] = useState(() => guess(bottom));
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios') return;
    // Known before it's up, so what stands over it goes there with it.
    const coming = Keyboard.addListener('keyboardWillShow', (e) => setTall(Math.round(e.endCoordinates.height)));
    return () => coming.remove();
  }, []);
  useAnimatedReaction(
    () => (info.state.get() === KeyboardState.OPEN ? Math.round(info.height.get()) : 0),
    (now, last) => {
      if (now > 0 && now !== last) scheduleOnRN(setTall, now);
    },
  );
  return { info, tall };
}
