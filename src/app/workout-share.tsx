import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { createRef, useEffect, useMemo, useState, type ComponentRef } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { CARD_HEIGHT, CARD_WIDTH, Checkerboard, type CardData } from '@/components/share/card-parts';
import { FullWorkoutCard } from '@/components/share/full-workout-card';
import { coverSize, PhotoCard, type Photo } from '@/components/share/photo-card';
import { RecordCard } from '@/components/share/record-card';
import { ShapeCard } from '@/components/share/shape-card';
import { SharePager } from '@/components/share/share-pager';
import { ShareText } from '@/components/share/share-text';
import { StickerCard } from '@/components/share/sticker-card';
import { WeekCard } from '@/components/share/week-card';
import { WhiteStatusBar } from '@/components/white-status-bar';
import { accents, type AccentId } from '@/constants/accents';
import { hex, spacing, useColors } from '@/constants/theme';
import { getExerciseHistory } from '@/db/exercises';
import { getPlannedNames } from '@/db/schedule';
import { updateSetting } from '@/db/settings';
import type { Db, Unit } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, getWeekWorkouts, getWorkoutDetail } from '@/db/workouts';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import {
  cardNames,
  cardOrder,
  heroRecords,
  openingCard,
  recordsText,
  shareWeek,
  summaryLine,
  weeklyBests,
  type ShareCardId,
} from '@/lib/share-cards';
import { cardPicture } from '@/lib/share-image';
import { workoutText } from '@/lib/workout-text';

/** Android before 11 saves only with storage permission, which this app doesn't ask for. */
const canSave = process.env.EXPO_OS !== 'android' || Number(Platform.Version) >= 30;

type Loaded = Omit<CardData, 'unit' | 'accent'>;

/** Everything the cards are drawn from, but the person's unit and accent. */
async function loadShare(db: Db, id: string, today: number): Promise<Loaded | null> {
  const [workout, summary, planned] = await Promise.all([
    getWorkoutDetail(db, id),
    getFinishSummary(db, id),
    getPlannedNames(db),
  ]);
  if (!workout || !summary) return null;
  const records = heroRecords(summary.records);
  const hero = records[0];
  const line = hero ? weeklyBests(await getExerciseHistory(db, hero.exercise_id), hero.kind, summary.ended_at) : null;
  const weekStart = startOfWeek(startOfDay(summary.started_at));
  let day = 6;
  while (day > 0 && summary.started_at < addDays(weekStart, day)) day--;
  const week = shareWeek(weekStart, today, await getWeekWorkouts(db, weekStart), new Set(planned.keys()), day);
  return { workout, summary, records, line, week };
}

/** A finished workout shared as a picture, from cards to swipe through, or as text. */
export default function WorkoutShare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const settings = useSettings();
  const loaded = useQuery((db) => loadShare(db, id, startOfDay(Date.now())), [id], {
    tables: ['workout', 'workout_exercise', 'workout_set', 'schedule'],
  });

  useEffect(() => {
    if (loaded === null) router.back();
  }, [loaded]);

  return (
    <View style={styles.page}>
      <WhiteStatusBar />
      {loaded && settings && (
        <Share loaded={loaded} unit={settings.unit} accent={settings.accent} lastCard={settings.share_card} />
      )}
    </View>
  );
}

function Share({ loaded, unit, accent, lastCard }: { loaded: Loaded; unit: Unit; accent: AccentId; lastCard: string }) {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'image' | 'text'>('image');
  const order = useMemo(() => cardOrder(loaded.records.length > 0), [loaded.records.length]);
  const [index, setIndex] = useState(() => order.indexOf(openingCard(order, lastCard)));
  const current = order[index];
  const go = useSharedValue<number | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const frame = { x: useSharedValue(0), y: useSharedValue(0), scale: useSharedValue(1) };
  const [capturing, setCapturing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const refs = useMemo(() => new Map(order.map((card) => [card, createRef<ComponentRef<typeof View>>()])), [order]);
  const data: CardData = { ...loaded, unit, accent: accents[accent] };

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1000);
    return () => clearTimeout(timer);
  }, [saved]);

  // The card the screen opens on next time. A record's card shows whenever there is one, so it says nothing.
  const remember = (card: ShareCardId) => {
    if (card !== 'record' && card !== lastCard) updateSetting(db, 'share_card', card);
  };

  const picture = async (card: ShareCardId) => {
    setCapturing(true);
    try {
      // Once the card has drawn without its control.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const view = refs.get(card);
      return view ? await cardPicture(view, `wellstead-${loaded.summary.number}-${card}`) : null;
    } finally {
      setCapturing(false);
    }
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Android 11 and later add to the gallery without asking; iPhone asks to add only, never to read.
      if (process.env.EXPO_OS === 'ios') {
        const allowed = await MediaLibrary.requestPermissionsAsync(true);
        if (!allowed.granted) {
          if (!allowed.canAskAgain) toSettings('Allow Wellstead to Add to Photos');
          return;
        }
      }
      const file = await picture(current);
      if (!file) return;
      await MediaLibrary.Asset.create(file.uri);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSaved(true);
      remember(current);
    } catch {
      // Not saved: the button stays as it was.
    } finally {
      setBusy(false);
    }
  };

  const more = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await picture(current);
      if (!file) return;
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
      remember(current);
    } catch {
      // Closed, or not shared: nothing to say.
    } finally {
      setBusy(false);
    }
  };

  const pick = async (camera: boolean) => {
    if (camera) {
      const allowed = await ImagePicker.requestCameraPermissionsAsync();
      if (!allowed.granted) {
        if (!allowed.canAskAgain) toSettings('Allow Wellstead to Use the Camera');
        return;
      }
    }
    let result: ImagePicker.ImagePickerResult;
    try {
      result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
    } catch {
      // The picker didn't open or didn't answer: the card stays as it was, and the button tries again.
      return;
    }
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    frame.x.set(0);
    frame.y.set(0);
    frame.scale.set(1);
    setPhoto({ uri: asset.uri, width: asset.width, height: asset.height });
  };

  const photoControl = (
    <Menu
      label={photo ? 'Change Photo' : 'Add Photo'}
      hitSlop={10}
      actions={[
        { title: 'Take Photo', icon: { ios: 'camera', android: 'photo_camera' }, onPress: () => pick(true) },
        {
          title: 'Choose Photo',
          icon: { ios: 'photo.on.rectangle', android: 'photo_library' },
          onPress: () => pick(false),
        },
      ]}>
      <View style={photo ? styles.photoSmall : styles.photoLarge}>
        <Icon ios="camera" android="photo_camera" size={photo ? 18 : 28} color="#FFFFFF" weight="semibold" />
      </View>
    </Menu>
  );

  const card = (i: number) => {
    const id = order[i];
    return (
      <View ref={refs.get(id)} collapsable={false} style={styles.card}>
        {id === 'record' && <RecordCard data={data} />}
        {id === 'photo' && (
          <PhotoCard data={data} photo={photo} frame={frame} control={capturing ? null : photoControl} />
        )}
        {id === 'full' && <FullWorkoutCard data={data} />}
        {id === 'shape' && <ShapeCard data={data} />}
        {id === 'sticker' && <StickerCard data={data} />}
        {id === 'week' && <WeekCard data={data} />}
      </View>
    );
  };

  const snippets = [
    { title: 'Full Workout', text: workoutText(loaded.workout, unit) },
    { title: 'Summary', text: summaryLine(loaded.summary, unit) },
    ...(loaded.summary.records.length > 0
      ? [{ title: 'Records', text: recordsText(loaded.summary.records, unit) }]
      : []),
  ];

  return (
    <>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.close, { top: insets.top + 10, opacity: pressed ? 0.6 : 1 }]}>
          <Icon ios="xmark" android="close" size={15} color={hex.dark.text} weight="bold" />
        </Pressable>
        <View style={styles.segments} accessibilityRole="tablist">
          {(['image', 'text'] as const).map((m) => (
            <Pressable
              key={m}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === m }}
              onPress={() => {
                if (mode !== m) Haptics.selectionAsync();
                setMode(m);
              }}
              style={[styles.segment, mode === m && styles.segmentOn]}>
              <Text style={[styles.segmentText, mode === m && styles.segmentTextOn]}>
                {m === 'image' ? 'Image' : 'Text'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {mode === 'text' ? (
        <ShareText snippets={snippets} fill={c.accentFill} bottom={insets.bottom + spacing.md} />
      ) : (
        <>
          <View style={styles.pager}>
            <SharePager
              count={order.length}
              initial={index}
              onIndex={(i) => {
                setIndex(i);
                setSaved(false);
                Haptics.selectionAsync();
              }}
              card={card}
              behind={(i) => (order[i] === 'sticker' ? <Checkerboard /> : null)}
              framing={{ active: current === 'photo' && photo !== null, frame, cover: photo && coverSize(photo) }}
              go={go}
            />
          </View>
          <View
            style={styles.dots}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={cardNames[current]}
            accessibilityValue={{ text: `${index + 1} of ${order.length}` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => go.set(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
            {order.map((id, i) => (
              <Pressable key={id} hitSlop={6} onPress={() => go.set(i)}>
                <View style={[styles.dot, i === index && styles.dotOn]} />
              </Pressable>
            ))}
          </View>
          <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.md }]}>
            {canSave && (
              <Pressable
                accessibilityRole="button"
                onPress={save}
                disabled={busy}
                style={({ pressed }) => [styles.action, styles.wide, { opacity: pressed ? 0.7 : 1 }]}>
                <Icon
                  ios={saved ? 'checkmark' : 'arrow.down.to.line'}
                  android={saved ? 'check' : 'download'}
                  size={18}
                  color={hex.dark.text}
                  weight="semibold"
                />
                <Text style={styles.actionText}>Save</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More"
              onPress={more}
              disabled={busy}
              style={({ pressed }) => [
                styles.action,
                canSave ? styles.round : styles.wide,
                { opacity: pressed ? 0.7 : 1 },
              ]}>
              <Icon ios="square.and.arrow.up" android="share" size={18} color={hex.dark.text} weight="semibold" />
              {!canSave && <Text style={styles.actionText}>Share</Text>}
            </Pressable>
          </View>
        </>
      )}
    </>
  );
}

/** Once a permission can't be asked for again, only Settings can give it. */
function toSettings(title: string) {
  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Settings', onPress: () => Linking.openSettings() },
  ]);
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: hex.dark.background },
  top: { alignItems: 'center', paddingBottom: 18 },
  close: {
    position: 'absolute',
    left: spacing.md,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: hex.dark.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segments: {
    flexDirection: 'row',
    width: 180,
    height: 36,
    padding: 3,
    borderRadius: 18,
    backgroundColor: hex.dark.surface,
  },
  segment: { flex: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#3A3A3C' },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#A1A1A6' },
  segmentTextOn: { color: hex.dark.text },
  pager: { flex: 1 },
  card: { width: CARD_WIDTH, height: CARD_HEIGHT },
  photoLarge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoSmall: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 40 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.3)' },
  dotOn: { width: 18, backgroundColor: hex.dark.text },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  action: {
    height: 54,
    borderRadius: 27,
    backgroundColor: hex.dark.surface,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wide: { flex: 1 },
  round: { width: 54 },
  actionText: { fontSize: 16, fontWeight: '600', color: hex.dark.text },
});
