import type { SkImage } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';

import { letGo, unpack } from '@/components/one/pictures';

import * as art from './art';

type Box = { x: number; y: number; width: number; height: number };
type Packed = Box & { source: number };
/** A picture unpacked, and the part of the stage it covers. */
export type Shown = Box & { image: SkImage };

export type Pictures = {
  room: Shown;
  logo: Shown;
  glow: Shown;
  floors: Shown[];
  bars: Shown[];
  /** The lifter, picture by picture, or only the last while the others are on their way. */
  pull: Shown[];
};

const all = (pictures: Packed[]): Promise<Shown[]> =>
  Promise.all(pictures.map(async ({ source, ...to }) => ({ image: await unpack(source), ...to })));

/** What it takes to show them holding the bar up, and then the lift. */
async function standing() {
  const [[room, logo, glow], floors, bars, pull] = await Promise.all([
    all([art.room, art.logo, art.glow]),
    all(art.floors),
    all(art.bars),
    all(art.pull.slice(-1)),
  ]);
  return { room, logo, glow, floors, bars, pull };
}

/**
 * The first screen's pictures as they come, the lift's last: null before any, and `failed` once they can't be read.
 * Unpacked they're large, so they go with the screen.
 */
export function useWelcomePictures(): { pictures: Pictures | null; failed: boolean } {
  const [held, setHeld] = useState<{ pictures: Pictures | null; failed: boolean }>({ pictures: null, failed: false });
  useEffect(() => {
    let wanted = true;
    const images: SkImage[] = [];
    const keep = (shown: Shown[]) => images.push(...shown.map(({ image }) => image));
    const drop = () => letGo(images.splice(0));
    const load = async () => {
      const still = await standing();
      keep([still.room, still.logo, still.glow, ...still.floors, ...still.bars, ...still.pull]);
      if (!wanted) return drop();
      setHeld({ pictures: still, failed: false });
      const lift = await all(art.pull.slice(0, -1));
      keep(lift);
      if (!wanted) return drop();
      setHeld({ pictures: { ...still, pull: [...lift, ...still.pull] }, failed: false });
    };
    load().catch(() => wanted && setHeld((now) => ({ ...now, failed: true })));
    return () => {
      wanted = false;
      // Once the canvas that shows them is gone too.
      setTimeout(drop, 1000);
    };
  }, []);
  return held;
}
