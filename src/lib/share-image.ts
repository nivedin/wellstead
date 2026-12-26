import { makeImageFromView, Skia, type SkImage } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

/** A story's size: every card is shared at this. */
const STORY = { width: 1080, height: 1920 };

/** At a story's size: drawn at 3× a card already is; at other screen densities, resampled. */
function atStorySize(image: SkImage): SkImage {
  if (image.width() === STORY.width && image.height() === STORY.height) return image;
  const surface = Skia.Surface.Make(STORY.width, STORY.height);
  if (!surface) return image;
  const canvas = surface.getCanvas();
  // See-through to start with, as the Sticker card is.
  canvas.clear(Skia.Color('transparent'));
  canvas.drawImageRectCubic(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(0, 0, STORY.width, STORY.height),
    1 / 3,
    1 / 3,
  );
  surface.flush();
  return surface.makeImageSnapshot();
}

/** A card's view drawn into a PNG in the cache, see-through where the card is, ready to save or send. */
export async function cardPicture(
  view: RefObject<ComponentRef<typeof View> | null>,
  name: string,
): Promise<File | null> {
  // Skia's types still take a class component's ref; a view's works the same.
  const image = await makeImageFromView(view as unknown as RefObject<null>);
  if (!image) return null;
  const file = new File(Paths.cache, `${name}.png`);
  file.create({ overwrite: true });
  await file.write(atStorySize(image).encodeToBytes());
  return file;
}
