import { reloadAppAsync } from 'expo';
import { useEffect, useRef } from 'react';
import { useWindowDimensions } from 'react-native';

/**
 * Skia draws at the density the app began with. Where Android changes it meanwhile, as Display size in its settings
 * does, or a phone that lowers its resolution to save battery, the app begins again: each picture would be too large
 * or too small till then.
 */
export function Density() {
  const { scale } = useWindowDimensions();
  const began = useRef(scale);

  useEffect(() => {
    if (scale !== began.current) reloadAppAsync('Density').catch(() => {});
  }, [scale]);
  return null;
}
