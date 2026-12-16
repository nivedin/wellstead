import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { hex, useColors } from '@/constants/theme';

import type { BodyLook } from './body-scene';

/** The body on the page: grey where untrained, the accent where trained. */
export function useBodyLook(): BodyLook {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return useMemo(
    () => ({
      clay: scheme === 'dark' ? '#44444A' : '#B4B4BC',
      accent: c.accent as string,
      background: hex[scheme].background,
      lift: scheme === 'dark' ? 0.5 : 0.15,
    }),
    [scheme, c.accent],
  );
}

/** A channel of `hex` at `share` of its brightness, as hex. */
function dim(color: string, share: number) {
  const channel = (at: number) =>
    Math.round(parseInt(color.slice(at, at + 2), 16) * share)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** The body on the accent's lights, the same in either theme: a shade of the light where untrained, near white where trained. */
export function useGradientBodyLook(): BodyLook {
  const { gradient } = useColors();
  return useMemo(
    () => ({ clay: dim(gradient.left, 0.42), accent: '#EDEDED', background: gradient.base, lift: 0.5 }),
    [gradient.left, gradient.base],
  );
}
