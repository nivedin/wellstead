const FINGER = 44;

/**
 * Takes a control `size` across to the 44pt a finger needs without moving it: padding, pulled back
 * by the same margin. For the view inside a pressable. Hit slop can't do this on Android, where it
 * ends at the parent's edge.
 */
export function tapTarget(size: number) {
  const pad = Math.max(0, (FINGER - size) / 2);
  return { padding: pad, margin: -pad };
}

/**
 * The same for an icon in a native header, which only takes touches inside what it lays out: a
 * real 44pt box, the icon against the edge it had, or in the middle of the glass iOS puts round it.
 */
export const headerIcon = {
  width: FINGER,
  height: FINGER,
  alignItems: process.env.EXPO_OS === 'ios' ? 'center' : 'flex-end',
  justifyContent: 'center',
} as const;
