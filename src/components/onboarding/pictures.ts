import { useEffect, useState } from 'react';

import { unpack, type Art, type Picture, type Side } from '@/components/one/pictures';

import * as art from './art';

/** By night and by day, with where the muscles are in either. */
const sides: { dark: Side; light: Side } = { dark: { ...art.dark, ...art.mask }, light: { ...art.light, ...art.mask } };
export const sideOf = (dark: boolean): Side => (dark ? sides.dark : sides.light);

/** Unpacked, so that no frame has to wait for it, and only while one of the scenes near the one shown needs it. */
const kept = new Map<number, Promise<Picture>>();

const whole = async ({ source, ...to }: Art): Promise<Picture> => {
  const image = await unpack(source);
  return { image, from: { x: 0, y: 0, width: image.width(), height: image.height() }, to };
};

function keep(art: Art): Promise<Picture> {
  const { source } = art;
  let picture = kept.get(source);
  if (!picture) {
    picture = whole(art);
    kept.set(source, picture);
    // One that couldn't be read is tried again the next time it's wanted.
    picture.catch(() => kept.delete(source));
  }
  return picture;
}

export const unpackAll = (dark: boolean, names: string[]) => Promise.all(names.map((name) => keep(sideOf(dark)[name])));

/** These pictures, in this order, or null until they're all here. */
export function useArt(dark: boolean, names: string[]): Picture[] | null {
  const key = `${dark}:${names.join()}`;
  const [held, setHeld] = useState<{ key: string; pictures: Picture[] } | null>(null);
  useEffect(() => {
    let wanted = true;
    unpackAll(dark, names).then(
      (pictures) => wanted && setHeld({ key, pictures }),
      () => {},
    );
    return () => {
      wanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the pictures themselves
  }, [key]);
  return held?.key === key ? held.pictures : null;
}

/** How long a scene is left alone to arrive before the next ones are made ready, and to go before its own are let go. */
const SETTLED = 700;

/** Makes `next` ready while `now` is looked at, a picture at a time, and lets go of every other. */
export function useKept(dark: boolean, now: string[], next: string[]) {
  const key = [...now, '|', ...next].join();
  useEffect(() => {
    let wanted = true;
    const side = sideOf(dark);
    const timer = setTimeout(async () => {
      const near = new Set([...now, ...next].map((name) => side[name].source));
      for (const [source, picture] of kept) {
        if (near.has(source)) continue;
        kept.delete(source);
        picture.then(({ image }) => image.dispose()).catch(() => {});
      }
      for (const name of next) {
        if (!wanted) return;
        await keep(side[name]).catch(() => {});
        // Room between two for a touch to be answered.
        await new Promise((done) => setTimeout(done, 16));
      }
    }, SETTLED);
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the pictures themselves
  }, [dark, key]);
}
