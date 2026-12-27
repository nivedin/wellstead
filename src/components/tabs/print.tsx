import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAccent } from '@/constants/theme';
import { BOX } from '@/lib/tabs/stance';
import { FIGURE } from '@/lib/table/lifter';

import { forgetStill, printKey, stillNow, wantStill, type Print, type PrintLook, type Still } from './prints';

export function usePrintLook(): PrintLook {
  return { dark: useColorScheme() === 'dark', accent: useAccent() };
}

type Props = {
  print: Print;
  /** How wide it's drawn; its height follows. */
  width: number;
  style?: StyleProp<ViewStyle>;
};

/** A small picture of the body. What it shows is said by the words beside it. */
export function PrintView({ print, width, style }: Props) {
  const look = usePrintLook();
  const key = printKey(print, look);
  const [held, setHeld] = useState<{ key: string; still: Still | null; tries: number }>({ key, still: stillNow(print, look), tries: 0 });
  // Another's place at once: a list hands a row's view on.
  if (held.key !== key) setHeld({ key, still: stillNow(print, look), tries: 0 });
  const { tries } = held;
  useEffect(
    () => (stillNow(print, look) ? undefined : wantStill(print, look, (still) => setHeld((now) => (now.key === key ? { ...now, still } : now)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the print and its look
    [key, tries],
  );
  // One that can't be read is made again, once.
  const lost = () => {
    if (tries > 0) return;
    forgetStill(print, look);
    setHeld({ key, still: null, tries: 1 });
  };

  const still = held.key === key ? held.still : null;
  const box = still?.box ?? (print.of === 'line' ? BOX : FIGURE);
  const k = width / box.width;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height: box.height * k }, style]}>
      {still && (
        <Image
          source={{ uri: still.uri }}
          recyclingKey={still.uri}
          contentFit="fill"
          onError={lost}
          transition={{ duration: 180, skipOnCacheHit: 'memory' }}
          style={{
            position: 'absolute',
            left: still.on.x * k,
            top: still.on.y * k,
            width: still.on.width * k,
            height: still.on.height * k,
          }}
        />
      )}
    </View>
  );
}
