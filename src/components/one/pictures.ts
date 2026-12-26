import { loadData, Skia, type SkFont, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';

import { CHARACTERS, type Widths } from '@/lib/one/figures';
import { systemFont } from '@/lib/system-font';

import * as art from './art';

/** Where a picture is and the part of the stage it covers. */
export type Art = { source: number; x: number; y: number; width: number; height: number };
type Box = { x: number; y: number; width: number; height: number };
/** A picture ready to draw: the whole of `image` goes on `to`. */
export type Picture = { image: SkImage; from: Box; to: Box };

const loading = new Map<number, Promise<Picture | null>>();

/** Read once and kept as the file it is: it's only unpacked to be drawn. */
function load({ source, ...to }: Art): Promise<Picture | null> {
  let picture = loading.get(source);
  if (!picture) {
    picture = loadData(source, (data) => Skia.Image.MakeImageFromEncoded(data)).then(
      (image) => image && { image, from: { x: 0, y: 0, width: image.width(), height: image.height() }, to },
    );
    loading.set(source, picture);
    // One that couldn't be read is tried again the next time it's wanted.
    picture.catch(() => loading.delete(source));
  }
  return picture;
}

/** A set of pictures by name. */
export type Side = Record<string, Art>;

/** Every picture as it is by night or by day. */
export const sideOf = (dark: boolean): Side => (dark ? art.dark : art.light);
/** Where each muscle is, on each picture of the body. */
export const masks: Side = art.mask;

/** These pictures, in this order. */
export async function loadPictures(side: Side, names: string[]): Promise<Picture[]> {
  const pictures = await Promise.all(names.map((name) => load(side[name])));
  if (pictures.includes(null)) throw new Error('A picture couldn\u2019t be read');
  return pictures as Picture[];
}

/** These pictures, in this order, or null until they're all here. */
export function usePictures(side: Side, names: string[]): Picture[] | null {
  const key = names.map((name) => side[name]?.source).join();
  const [held, setHeld] = useState<{ key: string; pictures: Picture[] } | null>(null);
  useEffect(() => {
    let wanted = true;
    const wants = names.map((name) => side[name]);
    if (wants.includes(undefined as never)) return;
    Promise.all(wants.map(load)).then(
      (pictures) => {
        if (wanted && pictures.every((p) => p !== null)) setHeld({ key, pictures });
      },
      () => {},
    );
    return () => {
      wanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the pictures themselves
  }, [key]);
  return held?.key === key ? held.pictures : null;
}

/** What the rest is drawn from: the lifter in the bar's light and out of it, where their muscles are, and the bar. */
export function useRestPictures(dark: boolean) {
  const pictures = usePictures(sideOf(dark), ['seat-cold-0', 'seat-cold-1', 'seat-hot-0', 'seat-hot-1']);
  const where = usePictures(masks, ['seat-0', 'seat-1', 'seat-2', 'seat-3']);
  const bar = usePictures(sideOf(dark), ['rest-bar'])?.[0];
  return { pictures, where, bar };
}

/** Type for the stage: the big numbers' font at 100, how wide its characters are, and the words' beside them at 22. */
export type Type = { figures: SkFont; widths: Widths; words: SkFont };

const SIZE = 100;

function measured(figures: SkFont): Type {
  const advances = figures.getGlyphWidths(figures.getGlyphIDs(CHARACTERS));
  const widths = Object.fromEntries([...CHARACTERS].map((c, i) => [c, advances[i] / SIZE]));
  return { figures, widths, words: systemFont(22, '600') };
}

/** The system's own font, heavy. */
export const type: Type = measured(systemFont(SIZE, '700'));
