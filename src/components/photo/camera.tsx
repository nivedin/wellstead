import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressScale } from '@/components/press-scale';
import { fadeIn } from '@/lib/motion';
import { pickPhoto, toPhoto, type Photo } from '@/lib/photo';

import { RoundButton } from './round-button';

const SHUTTER = 80;

/** The frame's corners, each the first one turned. */
const corners = [
  { left: 0, top: 0 },
  { right: 0, top: 0, transform: [{ rotate: '90deg' }] },
  { right: 0, bottom: 0, transform: [{ rotate: '180deg' }] },
  { left: 0, bottom: 0, transform: [{ rotate: '270deg' }] },
];

type Props = { onPhoto: (photo: Photo) => void; onClose: () => void };

/** The camera, with corners to hold a board in, its light, and the library. */
export function PhotoCamera({ onPhoto, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [permission, ask, check] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [light, setLight] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  // Asked as the page opens: it's what it's for.
  const undecided = permission !== null && !permission.granted && permission.canAskAgain;
  const asked = useRef(false);
  // Android may be asked again after a first no; an iPhone takes it for good.
  const [no, setNo] = useState(false);
  const request = useCallback(async () => setNo(!(await ask()).granted), [ask]);
  useEffect(() => {
    if (!undecided || asked.current) return;
    asked.current = true;
    request();
  }, [undecided, request]);

  // Meanwhile it may have been turned on in Settings, or a yes for once have run out.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state === 'active') setNo(!(await check()).granted);
    });
    return () => subscription.remove();
  }, [check]);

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
  const again = permission?.canAskAgain === true;
  const refused = permission !== null && !granted && (no || !again);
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
      {granted && (
        <>
          <View pointerEvents="none" style={[styles.shade, styles.shadeTop, { height: insets.top + 110 }]} />
          <View pointerEvents="none" style={[styles.shade, styles.shadeFoot, { height: height * 0.28 }]} />
        </>
      )}
      {granted && ready && (
        <Animated.View entering={fadeIn(260)} pointerEvents="none" style={[styles.frame, frame]}>
          {corners.map((place, i) => (
            <View key={i} style={[styles.corner, place]}>
              <View style={styles.edge} />
              <View style={styles.line} />
            </View>
          ))}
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
          <PressScale onPress={() => (again ? request() : Linking.openSettings())} style={styles.settings}>
            <Text style={styles.settingsText}>{again ? 'Allow Camera' : 'Open Settings'}</Text>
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
  corner: { position: 'absolute', width: 32, height: 32 },
  line: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 32,
    height: 32,
    borderColor: '#FFFFFF',
    borderLeftWidth: 4,
    borderTopWidth: 4,
    borderTopLeftRadius: 8,
  },
  /** Round the line, so it's seen on a white board too. */
  edge: {
    position: 'absolute',
    left: -1.5,
    top: -1.5,
    width: 35,
    height: 35,
    borderColor: 'rgba(0,0,0,0.3)',
    borderLeftWidth: 7,
    borderTopWidth: 7,
    borderTopLeftRadius: 9.5,
  },
  /** Under the buttons and the clock, whatever the camera's looking at. */
  shade: { position: 'absolute', left: 0, right: 0 },
  shadeTop: { top: 0, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0))' },
  shadeFoot: { bottom: 0, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.8) 60%)' },
  said: {
    position: 'absolute',
    left: 24,
    right: 24,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  foot: {
    position: 'absolute',
    left: 32,
    right: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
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
  settings: {
    height: 56,
    borderRadius: 28,
    paddingHorizontal: 24,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  settingsText: { color: '#0B0B0C', fontSize: 17, fontWeight: '700' },
});
