import { File } from 'expo-file-system';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const ANDROID = process.env.EXPO_OS === 'android';
/** A body has to stand still this long before its picture's taken, in ms. */
const STOOD = 500;

function drop(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Gone already.
  }
}

/**
 * Android takes away what a body is drawn on once its page is out of sight, and when the page is back it's all made
 * again. So a picture is kept of the body as it last stood, which stands in for it from when its page is left until
 * it's drawn again. `of` is all that it's drawn by, but its turn; `there` says whether it still has what it's drawn on.
 */
export function useStandIn(of: string, there: () => boolean) {
  const focused = useIsFocused();
  const [picture, setPicture] = useState<{ uri: string; of: string } | null>(null);
  const [away, setAway] = useState(false);
  if (ANDROID && !focused && !away) setAway(true);

  const kept = useRef({ of, uri: null as string | null, moves: 0, wait: undefined as ReturnType<typeof setTimeout> | undefined });
  useEffect(() => {
    kept.current.of = of;
  }, [of]);
  useEffect(() => {
    const { current: mine } = kept;
    return () => {
      clearTimeout(mine.wait);
      mine.moves++;
      if (mine.uri) drop(mine.uri);
      mine.uri = null;
    };
  }, []);

  // A page that's only been covered in part has lost nothing.
  const back = useEffectEvent(() => {
    if (there()) setAway(false);
  });
  useEffect(() => {
    if (!ANDROID || !focused) return;
    const frame = requestAnimationFrame(() => back());
    return () => cancelAnimationFrame(frame);
  }, [focused]);

  return {
    /** The picture, and whether it's the one to be seen. */
    uri: picture?.uri ?? null,
    shown: away && picture?.of === of,
    /** To be told of each time the body's drawn; `take` makes a picture of it. */
    moved(moving: boolean, take: () => Promise<string | null>) {
      if (!ANDROID) return;
      const { current: mine } = kept;
      clearTimeout(mine.wait);
      const moves = ++mine.moves;
      if (moving) return;
      mine.wait = setTimeout(async () => {
        const as = mine.of;
        const uri = await take().catch(() => null);
        if (uri === null) return;
        // It has moved since, or it's gone.
        if (mine.moves !== moves) return drop(uri);
        const before = mine.uri;
        mine.uri = uri;
        setPicture({ uri, of: as });
        if (before) drop(before);
      }, STOOD);
    },
    /** To be told once the body is drawn again. */
    drawn: () => setAway(false),
  };
}
