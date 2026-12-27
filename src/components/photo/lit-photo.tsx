import { Image } from 'expo-image';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { fadeIn } from '@/lib/motion';
import type { Photo } from '@/lib/photo';
import type { Box } from '@/lib/photo-protocol';

/** Room around a line of writing, as a share of the photo. */
const ROOM = 0.006;
/** How far from the screen's shape a photo may be and still fill it, a little cut off, rather than leave a sliver of black. */
const NEARLY = 1.08;

type Props = {
  photo: Photo;
  /** How bright it is where nothing's lit. */
  dim: number;
  /** The lines read so far, each lit as it comes. */
  lit?: Box[];
};

/** The photo over the whole screen: as the camera showed it, or all of one from the library. */
export function LitPhoto({ photo, dim, lit = [] }: Props) {
  const { width, height } = useWindowDimensions();
  const fits = [width / photo.width, height / photo.height];
  const whole = Math.min(...fits);
  const filled = Math.max(...fits);
  const scale = photo.taken || filled < whole * NEARLY ? filled : whole;
  const size = { width: photo.width * scale, height: photo.height * scale };
  const at = { left: (width - size.width) / 2, top: (height - size.height) / 2 };
  return (
    <View style={[StyleSheet.absoluteFill, styles.page]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={photo.uri} contentFit="fill" style={[styles.photo, size, at, { opacity: dim }]} />
      {lit.map((box, i) => {
        const left = Math.max(0, box.x - ROOM) * size.width;
        const top = Math.max(0, box.y - ROOM) * size.height;
        return (
          <Animated.View
            key={i}
            entering={fadeIn(220)}
            style={[
              styles.line,
              {
                left: at.left + left,
                top: at.top + top,
                width: Math.min(1, box.x + box.width + ROOM) * size.width - left,
                height: Math.min(1, box.y + box.height + ROOM) * size.height - top,
              },
            ]}>
            <Image source={photo.uri} contentFit="fill" style={[styles.photo, size, { left: -left, top: -top }]} />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** One place on the photo, as large as fits, with what's around it filling the rest. */
export function PhotoCrop({ photo, box, width, height }: { photo: Photo; box: Box; width: number; height: number }) {
  const scale = Math.min(
    width / ((box.width + 2 * ROOM) * photo.width),
    height / ((box.height + 2 * ROOM) * photo.height),
  );
  const size = { width: photo.width * scale, height: photo.height * scale };
  // Its middle in the middle, but never past the photo's edge.
  const within = (middle: number, room: number, whole: number) =>
    whole <= room ? (room - whole) / 2 : -Math.min(Math.max(middle * whole - room / 2, 0), whole - room);
  const at = {
    left: within(box.x + box.width / 2, width, size.width),
    top: within(box.y + box.height / 2, height, size.height),
  };
  return (
    <View style={[styles.crop, { width, height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={photo.uri} contentFit="fill" style={[styles.photo, size, at]} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#000000', overflow: 'hidden' },
  photo: { position: 'absolute' },
  line: { position: 'absolute', overflow: 'hidden', borderRadius: 4 },
  crop: { overflow: 'hidden', borderRadius: 16, borderCurve: 'continuous' },
});
