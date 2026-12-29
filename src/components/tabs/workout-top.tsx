import { useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Glides } from '@/components/glide/glide';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import type { TemplateFolder, Workout } from '@/db/types';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn } from '@/lib/motion';
import { heavyWidth } from '@/lib/system-font';
import { BARE, BUTTON, NAME, UNDER_NAMES, type StandFit } from '@/lib/tabs/fit';
import { firstNames } from '@/lib/today';
import { formatDuration } from '@/lib/units';
import type { Offer } from '@/lib/use-offers';
import { useNow } from '@/lib/use-now';

import type { From } from './menu';
import { EDGE, RoundButton, useRoom, words } from './parts';
import { HeadButton, MeButton, TabHead } from './tab-head';
import { WorkoutPicker } from './workout-picker';

/** From the status bar's foot: the folders, then where a finger can move the names from. */
const FOLDERS = 51;
const FOLDER = 44;
/** The room the button's words have beside the round one, and between its own sides. */
const BESIDE = BUTTON + 12;
const PADDED = 40;

type Props = {
  /** Undefined until they're known: the page stands without them meanwhile. */
  offers: Offer[] | undefined;
  /** Another folder's come in where they are. */
  of: string;
  front: number;
  onFront: (i: number) => void;
  /** Every one by name. Null with too few to need it. */
  onNames: (() => void) | null;
  folders: TemplateFolder[];
  /** The one whose templates these are, or null for all of them. */
  folder: string | null;
  onFolder: (id: string | null) => void;
  /** The one that's chosen, tapped again. */
  onFolderMenu: (folder: TemplateFolder, from: From) => void;
  fit: StandFit;
  width: number;
  /** The status bar's height. */
  top: number;
  /** The tab has been opened, so the body's worth making. */
  opened: boolean;
  /** The workout in progress: it's gone on with, and none can be started. */
  running: Workout | null;
  /** It's in view, so that one's clock counts. */
  inView: boolean;
  onAdd: (from: From) => void;
  onSchedule: () => void;
  /** Starts the chosen one, makes a new one, or goes on with the one in progress. */
  onStart: () => void;
  onOpen: () => void;
  onEmpty: () => void;
};

/** Workout's first screen: one body, what each workout trains lit on it, their names under it, and Start for the chosen one. */
export function WorkoutTop({ offers, of, front, onFront, onNames, fit, width, top, opened, running, inView, ...props }: Props) {
  const { folders, folder, onFolder, onFolderMenu, onStart, onOpen, onEmpty } = props;
  const paper = usePaper();
  const add = useRef<ComponentRef<typeof View>>(null);
  const chars = useRoom(width - 2 * EDGE, 17);
  const fits = useFits();
  const pool = POOL[paper.dark ? 'dark' : 'light'];
  const offer = offers?.[front];
  const start = `Start ${offer?.name}`;

  return (
    <View style={{ height: fit.height }}>
      <View
        pointerEvents="none"
        style={[
          styles.pool,
          { height: fit.height + 90, experimental_backgroundImage: `radial-gradient(60% 34% at 50% 33%, ${pool}, ${pool}00)` },
        ]}
      />
      {offers && offer && (
        <WorkoutPicker
          offers={offers}
          of={of}
          front={front}
          onFront={onFront}
          onOpen={onOpen}
          fit={fit}
          width={width}
          top={top + FOLDERS + FOLDER}
          opened={opened}
          goes={!running || running.name === offer.name}
        />
      )}

      <TabHead title="Workout" top={top}>
        <HeadButton ref={add} icon={{ ios: 'plus', android: 'add' }} label="New" onPress={() => props.onAdd(add)} />
        <HeadButton icon={{ ios: 'calendar', android: 'calendar_month' }} label="Weekly Schedule" onPress={props.onSchedule} />
        <MeButton />
      </TabHead>

      <View pointerEvents="box-none" style={[styles.folders, { top: top + FOLDERS }]}>
        {folders.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.row}>
            <Folder name="All" chosen={folder === null} onPress={() => onFolder(null)} />
            {folders.map((f) => (
              <Folder
                key={f.id}
                name={f.name}
                chosen={f.id === folder}
                onPress={(from) => (f.id === folder ? onFolderMenu(f, from) : onFolder(f.id))}
                more
              />
            ))}
          </ScrollView>
        )}
        {onNames && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="All Workouts"
            onPress={onNames}
            style={({ pressed }) => [styles.names, pressed && styles.pressed]}>
            {[20, 20, 13].map((wide, i) => (
              <View key={i} style={[styles.line, { width: wide, backgroundColor: paper.ink }]} />
            ))}
          </Pressable>
        )}
      </View>

      {offer && (
        <Animated.View entering={fadeIn(320)} pointerEvents="box-none" style={[styles.under, { top: fit.names + NAME + UNDER_NAMES }]}>
          <Pressable
            disabled={!offer.template}
            accessibilityRole="button"
            accessibilityElementsHidden={!offer.template}
            importantForAccessibility={offer.template ? 'yes' : 'no-hide-descendants'}
            onPress={onOpen}
            style={({ pressed }) => [{ marginBottom: fit.over }, pressed && styles.pressed]}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, styles.middle, { color: paper.ink }]}>
              {firstNames(offer.holds, 3, chars) || ' '}
            </Text>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, styles.middle, { color: paper.dim }]}>
              {[offer.size, offer.last].filter(Boolean).join(' · ') || ' '}
            </Text>
          </Pressable>
          <View style={styles.act}>
            {running ? (
              <Resume workout={running} counts={inView} onPress={onStart} />
            ) : (
              <Glides as="go" style={styles.go}>
                <GoButton
                  kind={offer.template ? 'start' : 'create'}
                  title={!offer.template ? offer.name : fits(start, BESIDE) ? start : 'Start'}
                  onPress={onStart}
                />
              </Glides>
            )}
            {offer.template && !running && (
              <Glides as="round">
                <RoundButton
                  icon={{ ios: 'list.bullet', android: 'format_list_bulleted' }}
                  label="Exercises, Edit and Duplicate"
                  onPress={onOpen}
                />
              </Glides>
            )}
          </View>
          {!running && (
            <Pressable
              accessibilityRole="button"
              onPress={onEmpty}
              style={({ pressed }) => [styles.bare, { marginTop: fit.under }, pressed && styles.pressed]}>
              <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
                Start Empty Workout
              </Text>
            </Pressable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

/** Whether the button has room for these words, with `beside` of its row taken. */
function useFits() {
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(MAX_TEXT_SCALE, fontScale);
  const row = Math.min(width, WIDEST) - 2 * EDGE - PADDED;
  return (title: string, beside: number) => heavyWidth(title, 21) * scale <= row - beside;
}

/** The one main button while a workout runs: back to it, and how long it's been. */
export function Resume({ workout, counts, onPress }: { workout: Workout; counts: boolean; onPress: () => void }) {
  const now = useNow(counts);
  const fits = useFits();
  const title = `Resume ${workout.name}`;
  const at = (time: number) => {
    const clock = formatDuration((time - workout.started_at) / 1000);
    return { kind: 'resume' as const, title: fits(`${title}  ${clock}`, 0) ? title : 'Resume', detail: clock, onPress };
  };
  // In view it's gone on from there, and what's over it mustn't be ahead of it.
  const says = () => ({ of: 'button' as const, props: at(counts ? now : Date.now()) });
  return (
    <Glides as="go" look={says} style={styles.go}>
      <GoButton {...at(now)} />
    </Glides>
  );
}

/** The light that falls on the page behind the body. */
const POOL = { dark: '#1D1618', light: '#FFFFFF' };
/** On a wide screen the buttons stay together. */
const WIDEST = 520;

type FolderProps = {
  name: string;
  chosen: boolean;
  /** Tapped again once it's chosen, it has more to it. */
  more?: boolean;
  onPress: (from: From) => void;
};

function Folder({ name, chosen, more = false, onPress }: FolderProps) {
  const paper = usePaper();
  const own = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      ref={own}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityHint={chosen && more ? 'Rename or delete' : undefined}
      hitSlop={{ left: 11, right: 11 }}
      onPress={() => onPress(own)}
      style={({ pressed }) => [styles.folder, pressed && styles.pressed]}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[words.text, chosen && words.strong, { color: chosen ? paper.ink : paper.dim }]}>
        {name}
      </Text>
      {chosen && more && <Icon ios="ellipsis" android="more_horiz" size={17} color={paper.ink} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // It runs on under what comes after the first screen.
  pool: { position: 'absolute', top: 0, left: 0, right: 0 },
  folders: { position: 'absolute', left: 0, right: 8, height: FOLDER, flexDirection: 'row', alignItems: 'center' },
  row: { alignItems: 'center', gap: 22, paddingLeft: EDGE, paddingRight: 12 },
  folder: { height: FOLDER, flexDirection: 'row', alignItems: 'center', gap: 6 },
  names: { marginLeft: 'auto', width: 44, height: 44, paddingLeft: 12, justifyContent: 'center', gap: 4, opacity: 0.82 },
  line: { height: 2, borderRadius: 1 },
  pressed: { opacity: 0.55 },
  under: { position: 'absolute', alignSelf: 'center', width: '100%', maxWidth: WIDEST, paddingHorizontal: EDGE },
  middle: { textAlign: 'center' },
  act: { flexDirection: 'row', gap: 12 },
  go: { flex: 1 },
  bare: { height: BARE, alignItems: 'center', justifyContent: 'center' },
});
