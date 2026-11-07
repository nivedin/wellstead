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
