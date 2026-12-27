import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { PHOTO_SIDE } from './photo-protocol';

/** A photo as it's shown and sent: upright, and small enough that Claude's places on it are its own pixels. */
export type Photo = {
  uri: string;
  width: number;
  height: number;
  /** A JPEG, in base64. */
  data: string;
  /** Taken here, so it fills the screen as the camera did; one from the library is shown whole. */
  taken: boolean;
};

/** Turns a photo upright, makes it no larger than is read, and leaves out where and when it was taken. */
export async function toPhoto(uri: string, taken: boolean): Promise<Photo> {
  const upright = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = upright;
  const image =
    Math.max(width, height) <= PHOTO_SIDE
      ? upright
      : await ImageManipulator.manipulate(upright)
          .resize(width > height ? { width: PHOTO_SIDE } : { height: PHOTO_SIDE })
          .renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return { uri: saved.uri, width: saved.width, height: saved.height, data: (saved.base64 ?? '').replace(/\s/g, ''), taken };
}

/** A photo from the library, null when none was chosen. The system's own picker shows it, so it needs no permission. */
export async function pickPhoto(): Promise<Photo | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1, exif: false });
  return picked.canceled ? null : toPhoto(picked.assets[0].uri, false);
}
