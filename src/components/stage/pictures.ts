import { useEffect, useState } from 'react';

import { unpack, type Art, type Picture, type Side } from '@/components/one/pictures';

import * as art from './art';

const sideOf = (dark: boolean): Side => (dark ? art.dark : art.light);

/** Unpacked, so that no frame has to wait for one, and only while a page with them is open. */
const kept = new Map<number, Promise<Picture>>();
let pages = 0;

const whole = async ({ source, ...to }: Art): Promise<Picture> => {
  const image = await unpack(source);
  return { image, from: { x: 0, y: 0, width: image.width(), height: image.height() }, to };
};

function keep(art: Art): Promise<Picture> {
  let picture = kept.get(art.source);
  if (!picture) {
    picture = whole(art);
    kept.set(art.source, picture);
    // One that couldn't be read is tried again the next time it's wanted.
    picture.catch(() => kept.delete(art.source));
  }
  return picture;
}

export const unpackAll = (dark: boolean, names: string[]) => Promise.all(names.map((name) => keep(sideOf(dark)[name])));

/** These pictures, in this order, or null until there are any. Those before them stay till they're all here. */
export function useStagePictures(dark: boolean, names: string[]): Picture[] | null {
  const key = `${dark}:${names.join()}`;
  const [held, setHeld] = useState<Picture[] | null>(null);
  useEffect(() => {
    pages++;
    return () => {
      if (--pages === 0) kept.clear();
    };
  }, []);
  useEffect(() => {
    let wanted = true;
    unpackAll(dark, names).then(
      (pictures) => wanted && setHeld(pictures),
      () => {},
    );
    return () => {
      wanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the pictures themselves
  }, [key]);
  return held;
}
