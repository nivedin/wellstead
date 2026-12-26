import { useEffect, useState } from 'react';

import { letGo, unpack, type Picture } from '@/components/one/pictures';
import { lift } from '@/components/onboarding/art';

/** How many pictures the bar moves by on one beat, from the floor to overhead in three. */
export const STEPS = 12;

/**
 * The lift's pictures, as many as are ready: none before the first beat's all are, or an empty list if they can't be
 * read. Unpacked they're large, so they go with the page.
 */
export function useLift(dark: boolean): Picture[] | null {
  const [held, setHeld] = useState<{ dark: boolean; pictures: Picture[] } | null>(null);
  useEffect(() => {
    let wanted = true;
    const pictures: Picture[] = [];
    const drop = () => letGo(pictures.splice(0).map(({ image }) => image));
    const load = async () => {
      const all = lift[dark ? 'dark' : 'light'];
      for (let from = 0; from < all.length; from = pictures.length) {
        const next = await Promise.all(
          all.slice(from, from + (from === 0 ? STEPS + 1 : STEPS)).map(async ({ source, ...to }) => {
            const image = await unpack(source);
            return { image, from: { x: 0, y: 0, width: image.width(), height: image.height() }, to };
          }),
        );
        pictures.push(...next);
        if (!wanted) return drop();
        setHeld({ dark, pictures: [...pictures] });
      }
    };
    load().catch(() => wanted && setHeld((now) => now ?? { dark, pictures: [] }));
    return () => {
      wanted = false;
      // Once the canvas that shows them is gone too.
      setTimeout(drop, 1000);
    };
  }, [dark]);
  return held?.dark === dark ? held.pictures : null;
}
