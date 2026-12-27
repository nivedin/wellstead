import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/press-scale';
import { fadeIn } from '@/lib/motion';
import { pickPhoto, toPhoto, type Photo } from '@/lib/photo';

import { RoundButton } from './round-button';

const SHUTTER = 80;

type Props = { onPhoto: (photo: Photo) => void; onClose: () => void };

/** The camera, with corners to hold a board in, its light, and the library. */
export function PhotoCamera({ onPhoto, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [light, setLight] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  // Asked as the page opens: it's what it's for.
  const undecided = permission !== null && !permission.granted && permission.canAskAgain;
  const asked = useRef(false);
  useEffect(() => {
    if (!undecided || asked.current) return;
    asked.current = true;
    ask();
  }, [undecided, ask]);

  /** One photo at a time, taken or chosen. */
  const once = async (get: () => Promise<Photo | null>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const photo = await get();
      if (photo) onPhoto(photo);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };
  const take = () =>
    once(async () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setFailed(false);
      const shot = await camera.current?.takePictureAsync({ quality: 0.92, exif: false });
      return shot ? toPhoto(shot.uri, true) : null;
    });
  const choose = () => {
    setFailed(false);
    return once(pickPhoto);
  };

  const granted = permission?.granted === true;
  const refused = permission !== null && !granted && !permission.canAskAgain;
  const said = refused ? 'The camera is off' : failed ? 'That didn’t work. Try again.' : null;
  const frame = { left: width * 0.045, right: width * 0.045, top: insets.top + 104, bottom: height * 0.28 };
  return (
    <View style={styles.page}>
      {granted && (
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={light}
          onCameraReady={() => setReady(true)}
          onMountError={() => setFailed(true)}
        />
      )}
      {granted && ready && (
        <Animated.View entering={fadeIn(260)} pointerEvents="none" style={[styles.frame, frame]}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
        </Animated.View>
      )}
      {said && (
        <Text accessibilityLiveRegion="polite" style={[styles.said, { top: height * 0.4 }]}>
          {said}
        </Text>
      )}

      <View style={[styles.head, { top: insets.top + 6 }]}>
        <RoundButton icon={{ ios: 'xmark', android: 'close' }} label="Close" onPress={onClose} />
        {granted && (
          <RoundButton
            icon={{ ios: 'bolt.fill', android: 'bolt' }}
            label="Light"
            on={light}
            onPress={() => {
              Haptics.selectionAsync();
              setLight(!light);
            }}
          />
        )}
      </View>

      <View style={[styles.foot, { bottom: insets.bottom + 30 }]}>
        <View style={styles.side}>
          <RoundButton
            icon={{ ios: 'photo.on.rectangle', android: 'photo_library' }}
            label="Choose a Photo"
            size={56}
            onPress={choose}
          />
        </View>
        {refused ? (
          <PressScale onPress={() => Linking.openSettings()} style={styles.settings}>
            <Text style={styles.settingsText}>Open Settings</Text>
          </PressScale>
        ) : (
          <PressScale
            scale={0.92}
            accessibilityLabel="Take Photo"
            disabled={!granted || !ready}
            onPress={take}
            style={[styles.shutter, (!granted || !ready) && styles.waiting]}>
            <View style={styles.inner} />
          </PressScale>
        )}
        <View style={styles.side} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  head: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between' },
  frame: { position: 'absolute' },
  corner: { position: 'absolute', width: 32, height: 32, borderColor: '#FFFFFF' },
  topLeft: { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 8 },
  topRight: { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 8 },
  bottomLeft: { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 8 },
  bottomRight: { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 8 },
  said: { position: 'absolute', left: 24, right: 24, textAlign: 'center', color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  foot: { position: 'absolute', left: 32, right: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { width: 56 },
  shutter: {
    width: SHUTTER,
    height: SHUTTER,
    borderRadius: SHUTTER / 2,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waiting: { opacity: 0.4 },
  inner: { width: SHUTTER - 18, height: SHUTTER - 18, borderRadius: SHUTTER / 2, backgroundColor: '#FFFFFF' },
  settings: { height: 56, borderRadius: 28, paddingHorizontal: 24, justifyContent: 'center', backgroundColor: '#FFFFFF' },
  settingsText: { color: '#0B0B0C', fontSize: 17, fontWeight: '700' },
});
