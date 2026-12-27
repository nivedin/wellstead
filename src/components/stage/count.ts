import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Easing, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

/** How long a count takes to rise, how much longer when that's all the way to the goal, and to fall. */
const RISES = 620;
const WHOLE = 260;
const FALLS = 420;
const slowing = Easing.out(Easing.cubic);

/** A day's count, that rises as more's logged and falls as some's taken back. Reaching the goal is felt. */
export function useCount(value: number, goal = Infinity): SharedValue<number> {
  const shown = useSharedValue(value);
  const before = useRef(value);
  useEffect(() => {
    const from = before.current;
    before.current = value;
    if (from === value) return;
    const whole = from < goal && value >= goal;
    const duration = value < from ? FALLS : RISES + (whole ? WHOLE : 0);
    shown.set(withTiming(value, { duration, easing: slowing }));
    if (!whole) return;
    const full = setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), duration * 0.8);
    return () => clearTimeout(full);
  }, [value, goal, shown]);
  return shown;
}

/** A goal, that moves to another when that's chosen. */
export function useGoal(goal: number): SharedValue<number> {
  const still = useReducedMotion();
  const top = useSharedValue(goal);
  useEffect(() => {
    top.set(still ? goal : withTiming(goal, { duration: FALLS, easing: slowing }));
  }, [goal, still, top]);
  return top;
}
